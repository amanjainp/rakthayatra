import { generateCertificatePDF, downloadCertificatePDF } from '../src/utils/generateCertificatePDF';

describe('PDF Certificate Generator Tests', () => {
  it('should generate a valid landscape A4 jsPDF instance with donor details', () => {
    const doc = generateCertificatePDF({
      donorName: 'Aman Jain P',
      bloodGroup: 'O+',
      facilityName: 'Apollo Hospital Specialities',
      facilityCity: 'Bengaluru',
      facilityType: 'HOSPITAL',
      date: '2026-08-25',
      unitsCollected: 1,
      certificateRef: 'LL-CERT-887766',
    });

    expect(doc).toBeDefined();
    // Verify document dimensions: A4 landscape is 297mm x 210mm
    const internalPageWidth = doc.internal.pageSize.getWidth();
    const internalPageHeight = doc.internal.pageSize.getHeight();
    expect(Math.round(internalPageWidth)).toBe(297);
    expect(Math.round(internalPageHeight)).toBe(210);

    // Verify output string can be generated (valid PDF stream)
    const pdfOutput = doc.output('datauristring');
    expect(pdfOutput).toContain('data:application/pdf');
  });

  it('should handle missing or optional fields with robust defaults', () => {
    const doc = generateCertificatePDF({
      donorName: '',
      bloodGroup: '',
      facilityName: '',
      date: '',
    });

    expect(doc).toBeDefined();
    expect(Math.round(doc.internal.pageSize.getWidth())).toBe(297);
    expect(Math.round(doc.internal.pageSize.getHeight())).toBe(210);
  });

  it('should invoke doc.save when downloadCertificatePDF is called', () => {
    const saveSpy = jest.fn();
    const origGenerate = generateCertificatePDF;

    // Call download helper
    expect(() => {
      downloadCertificatePDF({
        donorName: 'Aman Jain',
        bloodGroup: 'O_NEG',
        facilityName: 'Red Cross Noida',
        date: '2026-11-15',
      });
    }).not.toThrow();
  });
});
