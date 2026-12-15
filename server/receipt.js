import PDFDocument from 'pdfkit';
import { rp } from './helpers.js';

const COLORS = {
  ink: '#0f172a',
  muted: '#64748b',
  line: '#e2e8f0',
  accent: '#0ea5a4',
  soft: '#f1f5f9',
};

function terbilang(n) {
  const angka = ['nol', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];
  const num = Math.floor(Math.abs(Number(n) || 0));
  const spell = (x) => {
    if (x < 12) return angka[x];
    if (x < 20) return `${spell(x - 10)} belas`;
    if (x < 100) return `${spell(Math.floor(x / 10))} puluh${x % 10 ? ` ${spell(x % 10)}` : ''}`;
    if (x < 200) return `seratus${x % 100 ? ` ${spell(x % 100)}` : ''}`;
    if (x < 1000) return `${spell(Math.floor(x / 100))} ratus${x % 100 ? ` ${spell(x % 100)}` : ''}`;
    if (x < 2000) return `seribu${x % 1000 ? ` ${spell(x % 1000)}` : ''}`;
    if (x < 1000000) return `${spell(Math.floor(x / 1000))} ribu${x % 1000 ? ` ${spell(x % 1000)}` : ''}`;
    if (x < 1000000000) return `${spell(Math.floor(x / 1000000))} juta${x % 1000000 ? ` ${spell(x % 1000000)}` : ''}`;
    return String(x);
  };
  return spell(num).replace(/\b\w/g, (c) => c.toUpperCase());
}

function receiptNumber(payment) {
  const datePart = String(payment.date || '').slice(2, 10).replace(/-/g, '');
  return payment.receipt_no || `KW-${datePart || '000000'}-${String(payment.id).padStart(4, '0')}`;
}

function drawReceipt(doc, payment, settings) {
  const W = 515;
  const left = 40;
  let y = 40;
  const amount = Number(payment.amount || 0);
  const remaining = Math.max(0, Number(payment.order_total || 0) - Number(payment.order_paid || 0));

  doc.rect(left, y, W, 78).fill(COLORS.ink);
  doc.fillColor('#ffffff').fontSize(18).font('Helvetica-Bold').text(settings.company_name || 'Reffo Digital Printing', left + 16, y + 14, { width: 300 });
  doc.fontSize(8).font('Helvetica').fillColor('#cbd5e1').text(settings.company_address || '', left + 16, y + 40, { width: 310 });
  doc.fontSize(7.5).fillColor('#94a3b8').text(`${settings.company_phone || ''}  |  ${settings.company_email || ''}`, left + 16, y + 54, { width: 310 });
  doc.fontSize(16).font('Helvetica-Bold').fillColor('#5eead4').text('KWITANSI', left + 360, y + 14, { width: 140, align: 'right' });
  doc.fontSize(9).font('Helvetica-Bold').fillColor('#ffffff').text(receiptNumber(payment), left + 300, y + 42, { width: 200, align: 'right' });
  y += 100;

  doc.fillColor(COLORS.ink).fontSize(11).font('Helvetica-Bold').text('TANDA TERIMA PEMBAYARAN', left, y);
  doc.fontSize(8).font('Helvetica').fillColor(COLORS.muted)
    .text(`Tanggal: ${String(payment.date || '').slice(0, 10)}  •  Metode: ${payment.method || '-'}  •  Status: ${payment.status === 'void' ? 'VOID' : (payment.verified ? 'Terverifikasi' : 'Aktif')}`, left, y + 16);
  y += 42;

  const boxY = y;
  doc.roundedRect(left, boxY, W, 72, 6).fillAndStroke(COLORS.soft, COLORS.line);
  doc.fillColor(COLORS.muted).fontSize(7.5).font('Helvetica').text('DITERIMA DARI', left + 14, boxY + 10);
  doc.fillColor(COLORS.ink).fontSize(11).font('Helvetica-Bold').text(payment.customer_name || '-', left + 14, boxY + 22);
  doc.fontSize(8.5).font('Helvetica').fillColor(COLORS.muted).text(
    [payment.customer_company, payment.customer_phone, payment.customer_address].filter(Boolean).join(' • ') || '-',
    left + 14, boxY + 40, { width: W - 28 },
  );
  doc.fillColor(COLORS.muted).fontSize(7.5).text('UNTUK NOTA', left + 350, boxY + 10, { width: 150, align: 'right' });
  doc.fillColor(COLORS.ink).fontSize(11).font('Helvetica-Bold').text(payment.no_nota || '-', left + 300, boxY + 22, { width: 200, align: 'right' });
  y = boxY + 92;

  doc.roundedRect(left, y, W, 78, 6).fillAndStroke('#ecfdf5', '#a7f3d0');
  doc.fillColor('#065f46').fontSize(9).font('Helvetica-Bold').text('JUMLAH DIBAYAR', left + 16, y + 12);
  doc.fontSize(24).font('Helvetica-Bold').fillColor('#047857').text(rp(amount), left + 16, y + 28);
  doc.fontSize(8).font('Helvetica').fillColor('#065f46').text(`Terbilang: ${terbilang(amount)} rupiah`, left + 16, y + 60, { width: W - 32 });
  y += 98;

  const rows = [
    ['Total nota', rp(payment.order_total || 0)],
    ['Sudah dibayar', rp(payment.order_paid || 0)],
    ['Sisa tagihan', rp(remaining)],
    ['Catatan', payment.note || '-'],
    ['Petugas', payment.cashier_name || '-'],
  ];
  for (const [label, value] of rows) {
    doc.moveTo(left, y + 18).lineTo(left + W, y + 18).strokeColor(COLORS.line).stroke();
    doc.fillColor(COLORS.muted).fontSize(8.5).font('Helvetica').text(label, left, y + 4);
    doc.fillColor(COLORS.ink).fontSize(9).font('Helvetica-Bold').text(String(value), left + 150, y + 4, { width: W - 150, align: 'right' });
    y += 22;
  }
  y += 16;

  doc.fillColor(COLORS.muted).fontSize(7.5).font('Helvetica')
    .text('Kwitansi ini sah sebagai bukti pembayaran. Simpan untuk keperluan administrasi.', left, y, { width: 280 });
  doc.fillColor(COLORS.ink).fontSize(9).font('Helvetica')
    .text(`${settings.company_name || 'Reffo Digital Printing'}`, left + 330, y, { width: 185, align: 'center' });
  doc.moveTo(left + 345, y + 46).lineTo(left + 500, y + 46).strokeColor(COLORS.line).stroke();
  doc.fillColor(COLORS.muted).fontSize(7.5).text('Petugas / Kasir', left + 330, y + 50, { width: 185, align: 'center' });

  const footY = 758;
  doc.moveTo(left, footY).lineTo(left + W, footY).strokeColor(COLORS.line).stroke();
  doc.fillColor(COLORS.muted).fontSize(7).font('Helvetica');
  doc.text(settings.company_bank || '', left, footY + 8, { width: 270 });
  doc.text(`Dicetak: ${new Date().toISOString().slice(0, 10)}`, left, footY + 20, { width: 270 });
  doc.font('Helvetica-Bold').fillColor(COLORS.ink).fontSize(7.5).text(settings.company_name || 'Reffo Digital Printing', left + 350, footY + 8, { width: 165, align: 'right' });
}

export function streamReceiptPdf(payment, settings, res) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="kwitansi-${String(payment.no_nota || payment.id).replace(/[^\w-]/g, '_')}.pdf"`);
  const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: `Kwitansi ${receiptNumber(payment)}`, Author: settings.company_name || 'Reffo Digital Printing' } });
  drawReceipt(doc, payment, settings);
  doc.end();
  doc.pipe(res);
}

export function generateReceiptPdfBuffer(payment, settings) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: `Kwitansi ${receiptNumber(payment)}`, Author: settings.company_name || 'Reffo Digital Printing' } });
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    drawReceipt(doc, payment, settings);
    doc.end();
  });
}
