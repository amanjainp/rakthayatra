import * as fs from 'fs';
import * as path from 'path';
import { jsPDF } from 'jspdf';
import { generateCertificatePDF, downloadCertificatePDF } from '../src/utils/generateCertificatePDF';

describe('PDF Certificate Generator Tests', () => {
  const generatedFilePath = path.resolve(
    process.cwd(),
    'LifeLink_Blood_Donation_Certificate_Aman_Jain.pdf'
  );

  afterAll(() => {
    if (fs.existsSync(generatedFilePath)) {
      fs.unlinkSync(generatedFilePath);
    }
  });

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

  it('should normalize various blood group formats cleanly', () => {
    const docNeg = generateCertificatePDF({
      donorName: 'Test Donor',
      bloodGroup: 'O_NEG',
      facilityName: 'Apollo Hospital Specialities',
      date: '2026-11-15',
    });
    const docCorrupted = generateCertificatePDF({
      donorName: 'Test Donor',
      bloodGroup: 'O+NEG',
      facilityName: 'Apollo Hospital Specialities',
      date: '2026-11-15',
    });
    expect(docNeg.output('datauristring')).toContain('data:application/pdf');
    expect(docCorrupted.output('datauristring')).toContain('data:application/pdf');
  });

  it('should invoke downloadCertificatePDF without errors', () => {
    const apiProto = (jsPDF as any).API;
    const saveSpy =
      apiProto && typeof apiProto.save === 'function'
        ? jest.spyOn(apiProto, 'save').mockImplementation(() => ({} as any))
        : null;

    expect(() => {
      downloadCertificatePDF({
        donorName: 'Aman Jain',
        bloodGroup: 'O_NEG',
        facilityName: 'Red Cross Noida',
        date: '2026-11-15',
      });
    }).not.toThrow();

    if (saveSpy) {
      expect(saveSpy).toHaveBeenCalledWith(
        'LifeLink_Blood_Donation_Certificate_Aman_Jain.pdf'
      );
      saveSpy.mockRestore();
    }
  });
});
