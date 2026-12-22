import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../services/api';
import toast from 'react-hot-toast';

export interface EligibilityStatus {
  isEligible: boolean;
  nextEligibleDate?: string | null;
  lastDonationDate?: string | null;
  reasons?: string[];
}

export const useEligibility = (donorId?: string) => {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['eligibility', donorId],
    queryFn: async () => {
      try {
        if (!donorId) return null;
        const res = await apiClient.get(`/eligibility/donor/${donorId}`).catch(() => null);
        return (res?.data?.data?.eligibility || {
          isEligible: true,
          nextEligibleDate: null,
          lastDonationDate: null,
          reasons: [],
        }) as EligibilityStatus;
      } catch {
        return null;
      }
    },
    enabled: !!donorId,
  });

  const submitQuestionnaireMutation = useMutation({
    mutationFn: async (data: {
      weight: number;
      hadInfections: boolean;
      recentTattooOrPiercing: boolean;
      recentSurgery: boolean;
      isPregnantOrLactating: boolean;
      consentDpdp: boolean;
      donorProfileId?: string;
    }) => {
      const payload = {
        donorProfileId: data.donorProfileId,
        weight: data.weight,
        hasInfections: data.hadInfections,
        recentTattooOrPiercing: data.recentTattooOrPiercing,
        recentSurgery: data.recentSurgery,
        isPregnantOrBreastfeeding: data.isPregnantOrLactating,
      };
      const res = await apiClient.post('/eligibility', payload);
      return res.data;
    },
    onSuccess: (resData) => {
      const evaluated = resData?.data?.eligibility as EligibilityStatus | undefined;

      if (evaluated && donorId) {
        queryClient.setQueryData(['eligibility', donorId], evaluated);
      }
      queryClient.invalidateQueries({ queryKey: ['eligibility'] });
      queryClient.invalidateQueries({ queryKey: ['donorDashboard'] });

      if (evaluated?.isEligible) {
        toast.success('Assessment Passed! You are medically eligible to donate blood.');
      } else {
        const primaryReason = evaluated?.reasons?.[0];
        const nextDateStr = evaluated?.nextEligibleDate
          ? ` Next eligible date: ${new Date(evaluated.nextEligibleDate).toLocaleDateString()}.`
          : '';
        toast(
          primaryReason
            ? `Assessment Evaluated — Temporarily Deferred: ${primaryReason}${nextDateStr}`
            : `Assessment Evaluated — Temporarily deferred under blood safety guidelines.${nextDateStr}`,
          {
            icon: '⏳',
            duration: 6000,
          }
        );
      }
    },
    onError: (err: any) => {
      const errorMsg =
        err?.response?.data?.error?.message ||
        err?.message ||
        'Failed to submit medical eligibility screening.';
      toast.error(`Submission Failed: ${errorMsg}`);
    },
  });

  return {
    ...query,
    submitQuestionnaire: submitQuestionnaireMutation.mutateAsync,
    isSubmitting: submitQuestionnaireMutation.isPending,
  };
};
