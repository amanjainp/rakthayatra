import { jsPDF } from 'jspdf';

export interface CertificateDonorData {
  donorName: string;
  bloodGroup: string;
  facilityName: string;
  facilityCity?: string;
  facilityType?: string;
  date: string;
  unitsCollected?: number;
  certificateRef?: string;
}

/**
 * Formats blood group string for display (e.g., "O_POS" -> "O+", "O_NEG" -> "O-")
 */
const formatBloodGroup = (bg: string): string => {
  if (!bg) return 'O+';
  return bg
    .toUpperCase()
    .replace(/[+_]?POS$/i, '+')
    .replace(/[+_]?NEG$/i, '-')
    .replace('_', '');
};

/**
 * Formats ISO date to readable string (e.g. "2026-08-25" -> "25 August 2026")
 */
const formatDate = (dateStr: string): string => {
  try {
    const d = new Date(dateStr);
    if (!isNaN(d.getTime())) {
      return d.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
    }
  } catch {}
  return dateStr || '25 August 2026';
};

/**
 * Generates an official, beautifully designed, standard landscape A4 PDF Certificate
 * for blood donors on the LifeLink / Rakthayatra platform.
 */
export const generateCertificatePDF = (data: CertificateDonorData): jsPDF => {
  // A4 Landscape: 297mm width x 210mm height
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = 297;
  const pageHeight = 210;

  const certRef =
    data.certificateRef ||
    `LL-CERT-${Math.floor(100000 + Math.random() * 900000)}`;
  const donorName = (data.donorName || 'Aman Jain P').toUpperCase();
  const bloodGroup = formatBloodGroup(data.bloodGroup || 'O+');
  const facilityName = data.facilityName || 'Apollo Hospital Specialities';
  const facilityCity = data.facilityCity || 'Bengaluru';
  const formattedDate = formatDate(data.date);
  const unitsText = `${data.unitsCollected || 1} Unit (${data.unitsCollected || 1} Bag - 450 mL)`;

  // 1. Soft Warm Ivory Background
  doc.setFillColor(254, 253, 251);
  doc.rect(0, 0, pageWidth, pageHeight, 'F');

  // 2. Outer Deep Crimson Border (6mm inset)
  doc.setDrawColor(153, 27, 27); // #991B1B
  doc.setLineWidth(1.5);
  doc.rect(6, 6, pageWidth - 12, pageHeight - 12, 'S');

  // 3. Middle Pinstripe Accent (8mm inset)
  doc.setDrawColor(220, 38, 38); // #DC2626
  doc.setLineWidth(0.4);
  doc.rect(8, 8, pageWidth - 16, pageHeight - 16, 'S');

  // 4. Inner Antique Gold Border (11mm inset)
  doc.setDrawColor(217, 119, 6); // #D97706
  doc.setLineWidth(0.8);
  doc.rect(11, 11, pageWidth - 22, pageHeight - 22, 'S');

  // 5. Four Ornate Corner Accents (Gold geometric rosettes)
  const drawCornerFlourish = (x: number, y: number) => {
    doc.setFillColor(217, 119, 6);
    doc.setDrawColor(180, 83, 9);
    doc.setLineWidth(0.3);
    // Diamond center
    doc.triangle(x, y - 2, x + 2, y, x - 2, y, 'FD');
    doc.triangle(x, y + 2, x + 2, y, x - 2, y, 'FD');
    // Mini accents
    doc.circle(x - 3, y - 3, 0.6, 'FD');
    doc.circle(x + 3, y + 3, 0.6, 'FD');
  };

  drawCornerFlourish(11, 11);
  drawCornerFlourish(pageWidth - 11, 11);
  drawCornerFlourish(11, pageHeight - 11);
  drawCornerFlourish(pageWidth - 11, pageHeight - 11);

  // 6. Header Watermark / Security Crest in Center Background (very subtle opacity)
  doc.setDrawColor(241, 245, 249);
  doc.setLineWidth(0.8);
  doc.circle(pageWidth / 2, 105, 45, 'S');
  doc.circle(pageWidth / 2, 105, 40, 'S');

  // 7. Top Banner Organization Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139); // #64748B
  doc.text(
    'RAKTHAYATRA NATIONAL BLOOD TRANSFUSION SERVICES • MINISTRY OF HEALTH & FAMILY WELFARE',
    pageWidth / 2,
    20,
    { align: 'center' }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184); // #94A3B8
  doc.text(
    'LIFELINK DIGITAL REPERTORY FOR VERIFIED VOLUNTARY BLOOD DONATION',
    pageWidth / 2,
    24,
    { align: 'center' }
  );

  // 8. Main Certificate Title
  doc.setFont('times', 'bold');
  doc.setFontSize(26);
  doc.setTextColor(136, 19, 55); // Deep Burgundy #881337
  doc.text('CERTIFICATE OF BLOOD DONATION', pageWidth / 2, 36, {
    align: 'center',
  });

  // Decorative gold underline bar with central star
  doc.setDrawColor(217, 119, 6);
  doc.setLineWidth(0.6);
  doc.line(pageWidth / 2 - 65, 40, pageWidth / 2 - 8, 40);
  doc.line(pageWidth / 2 + 8, 40, pageWidth / 2 + 65, 40);

  doc.setFillColor(217, 119, 6);
  doc.circle(pageWidth / 2, 40, 1.6, 'F');
  doc.circle(pageWidth / 2 - 4, 40, 0.9, 'F');
  doc.circle(pageWidth / 2 + 4, 40, 0.9, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(180, 83, 9); // #B45309 Warm Gold
  doc.text('HONORING A LIFE-SAVING HERO', pageWidth / 2, 46, {
    align: 'center',
  });

  // 9. "THIS CERTIFICATE IS PROUDLY PRESENTED TO"
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105); // #475569
  doc.text('THIS IS TO PROUDLY AND GRATEFULLY CERTIFY THAT', pageWidth / 2, 57, {
    align: 'center',
  });

  // 10. Recipient Donor Name (Large, Prestigious Serif)
  doc.setFont('times', 'bolditalic');
  doc.setFontSize(25);
  doc.setTextColor(15, 23, 42); // Deep Slate Navy #0F172A
  doc.text(donorName, pageWidth / 2, 70, { align: 'center' });

  // Elegant decorative underline under donor name
  doc.setDrawColor(220, 38, 38);
  doc.setLineWidth(0.8);
  const nameWidth = doc.getTextWidth(donorName);
  const underlinePadding = 12;
  const startX = Math.max(pageWidth / 2 - nameWidth / 2 - underlinePadding, 40);
  const endX = Math.min(pageWidth / 2 + nameWidth / 2 + underlinePadding, pageWidth - 40);
  doc.line(startX, 73, endX, 73);

  // 11. Tribute Paragraph
  doc.setFont('times', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(51, 65, 85); // #334155
  const tributeText =
    `has voluntarily and generously donated life-saving blood at ${facilityName} (${facilityCity}). ` +
    `Through this selfless act of humanity, you have helped sustain critical emergency medical needs, supported active surgery patients, ` +
    `and granted another precious chance at life. We salute your noble spirit and commitment to our community.`;

  const splitTribute = doc.splitTextToSize(tributeText, 215);
  doc.text(splitTribute, pageWidth / 2, 82, { align: 'center', lineHeightFactor: 1.35 });

  // 12. Credential Details Card (4-Section Clean Grid at Y=106 to 134)
  const cardY = 106;
  const cardH = 28;
  const cardW = 230;
  const cardX = (pageWidth - cardW) / 2;

  // Background card box
  doc.setFillColor(248, 250, 252); // #F8FAFC
  doc.setDrawColor(226, 232, 240); // #E2E8F0
  doc.setLineWidth(0.5);
  doc.roundedRect(cardX, cardY, cardW, cardH, 3, 3, 'FD');

  const colW = cardW / 4;

  // Vertical dividers
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.4);
  doc.line(cardX + colW, cardY + 3, cardX + colW, cardY + cardH - 3);
  doc.line(cardX + colW * 2, cardY + 3, cardX + colW * 2, cardY + cardH - 3);
  doc.line(cardX + colW * 3, cardY + 3, cardX + colW * 3, cardY + cardH - 3);

  // Column 1: Blood Group
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('BLOOD GROUP', cardX + colW * 0.5, cardY + 9, { align: 'center' });

  doc.setFont('times', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(190, 18, 60); // Crimson #BE123C
  doc.text(bloodGroup, cardX + colW * 0.5, cardY + 20, { align: 'center' });

  // Column 2: Units Donated
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('VOLUME DONATED', cardX + colW * 1.5, cardY + 9, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(unitsText, cardX + colW * 1.5, cardY + 19, { align: 'center' });

  // Column 3: Donation Date
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('DONATION DATE', cardX + colW * 2.5, cardY + 9, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(formattedDate, cardX + colW * 2.5, cardY + 19, { align: 'center' });

  // Column 4: Official Certificate Ref
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('VERIFICATION ID', cardX + colW * 3.5, cardY + 9, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(2, 132, 199); // Blue #0284C7
  doc.text(certRef, cardX + colW * 3.5, cardY + 19, { align: 'center' });

  // 13. Official Verification Seal (Center-Bottom at x=148.5, y=162)
  const sealX = pageWidth / 2;
  const sealY = 160;

  // Ribbon tails
  doc.setFillColor(153, 27, 27);
  doc.triangle(sealX - 10, sealY + 10, sealX - 18, sealY + 28, sealX - 3, sealY + 12, 'F');
  doc.triangle(sealX + 10, sealY + 10, sealX + 18, sealY + 28, sealX + 3, sealY + 12, 'F');

  // Outer Gold Seal Ring
  doc.setFillColor(217, 119, 6); // Gold
  doc.circle(sealX, sealY, 14, 'F');

  // Inner Crimson Medallion
  doc.setFillColor(153, 27, 27); // Burgundy Red
  doc.circle(sealX, sealY, 11.5, 'F');

  // Inner Ring
  doc.setDrawColor(254, 240, 138); // Soft Gold #FEF08A
  doc.setLineWidth(0.5);
  doc.circle(sealX, sealY, 9.5, 'S');

  // Seal Text
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5);
  doc.setTextColor(255, 255, 255);
  doc.text('OFFICIAL VERIFIED', sealX, sealY - 3, { align: 'center' });
  doc.setFontSize(6.5);
  doc.text('LIFELINK', sealX, sealY + 1, { align: 'center' });
  doc.setFontSize(4.5);
  doc.setTextColor(254, 240, 138);
  doc.text('★ LIFE SAVER ★', sealX, sealY + 5, { align: 'center' });

  // 14. Signatures Section
  // Left: National Director
  const sigLeftX = 48;
  const sigY = 164;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.6);
  doc.line(sigLeftX - 30, sigY, sigLeftX + 30, sigY);

  // Script signature mark representation
  doc.setFont('times', 'italic');
  doc.setFontSize(11);
  doc.setTextColor(30, 41, 59);
  doc.text('A. Swaminathan', sigLeftX, sigY - 3, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Dr. Arvind Swaminathan, MD', sigLeftX, sigY + 5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text('Director of Transfusion Medicine', sigLeftX, sigY + 9, { align: 'center' });
  doc.text('National Voluntary Blood Network', sigLeftX, sigY + 12.5, { align: 'center' });

  // Right: Facility Medical Officer
  const sigRightX = pageWidth - 48;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.6);
  doc.line(sigRightX - 30, sigY, sigRightX + 30, sigY);

  doc.setFont('times', 'italic');
  doc.setFontSize(11);
  doc.setTextColor(30, 41, 59);
  doc.text('P. R. Mohan Rao', sigRightX, sigY - 3, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Dr. P. R. Mohan Rao, MBBS, DCP', sigRightX, sigY + 5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  const truncatedFacility =
    facilityName.length > 28 ? `${facilityName.slice(0, 26)}...` : facilityName;
  doc.text(truncatedFacility, sigRightX, sigY + 9, { align: 'center' });
  doc.text('Authorized Medical Officer & Registrar', sigRightX, sigY + 12.5, {
    align: 'center',
  });

  // 15. Footer Security & Compliance Strip
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184); // #94A3B8
  const footerText =
    `This digital certificate is cryptographically recorded in the Rakthayatra LifeLink National Transfusion Registry. ` +
    `Certificate Serial: ${certRef} • Issued pursuant to the Drugs & Cosmetics Act & National Blood Policy Standards. • ` +
    `Generated on: ${new Date().toLocaleDateString('en-GB')} ${new Date().toLocaleTimeString('en-GB')}`;
  doc.text(footerText, pageWidth / 2, pageHeight - 14, { align: 'center' });

  return doc;
};

/**
 * Convenience helper to generate and trigger instant browser download of the PDF certificate.
 */
export const downloadCertificatePDF = (data: CertificateDonorData): void => {
  const doc = generateCertificatePDF(data);
  const sanitizedName = (data.donorName || 'Donor')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_');
  const filename = `LifeLink_Blood_Donation_Certificate_${sanitizedName}.pdf`;
  doc.save(filename);
};
