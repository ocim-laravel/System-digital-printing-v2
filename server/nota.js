import PDFDocument from 'pdfkit';
import { rp } from './helpers.js';

const COLORS = {
  ink: '#0f172a',
  muted: '#64748b',
  line: '#e2e8f0',
  accent: '#0ea5a4',
  soft: '#f1f5f9',
  green: '#059669',
  amber: '#d97706',
  red: '#dc2626',
};

function dataBuffer(dataUrl) {
  if (!dataUrl || !dataUrl.includes(',')) return null;
  try { return Buffer.from(dataUrl.split(',')[1], 'base64'); } catch { return null; }
}

function statusText(order) {
  if (order.payment_status === 'lunas') return 'LUNAS';
  if (order.payment_status === 'dp') return 'DP / BELUM LUNAS';
  return 'BELUM LUNAS';
}

const CODE128_PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

function drawPdfCode128(doc, rawValue, x, y, boxW, boxH) {
  const value = String(rawValue || '').trim();
  if (!value) return;
  const codes = [104];
  let checksum = 104;
  let weight = 1;
  for (let i = 0; i < value.length; i += 1) {
    const ascii = value.charCodeAt(i);
    if (ascii < 32 || ascii > 126) continue;
    const sym = ascii - 32;
    codes.push(sym);
    checksum += sym * weight;
    weight += 1;
  }
  if (codes.length === 1) return;
  codes.push(checksum % 103, 106);

  const quiet = 10;
  let cursor = quiet;
  const bars = [];
  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code];
    for (let j = 0; j < pattern.length; j += 1) {
      const w = Number(pattern[j]);
      if (j % 2 === 0) bars.push([cursor, w]);
      cursor += w;
    }
  }
  const totalModules = cursor + quiet;
  const scale = boxW / totalModules;

  doc.roundedRect(x, y, boxW, boxH + 22, 4).fillAndStroke('#ffffff', COLORS.line);
  doc.fillColor(COLORS.ink);
  for (const [bx, bw] of bars) {
    doc.rect(x + bx * scale, y + 6, bw * scale, boxH - 4).fill(COLORS.ink);
  }
  doc.fillColor(COLORS.ink).fontSize(7).font('Helvetica-Bold').text(value, x, y + boxH + 5, { width: boxW, align: 'center' });
  doc.fillColor(COLORS.muted).fontSize(5.8).font('Helvetica').text('Barcode Scan Kasir', x, y + boxH + 14, { width: boxW, align: 'center' });
}

function buildNotaPdfDoc(order, settings) {
  const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: `Nota ${order.no_nota}`, Author: settings.company_name } });

  const W = 515;
  const left = 40;
  let y = 40;

  // Header band
  doc.rect(left, y, W, 92).fill('#0f172a');
  doc.fillColor('#ffffff').fontSize(21).font('Helvetica-Bold').text(settings.company_name || 'Reffo Digital Printing', left + 18, y + 18);
  doc.fontSize(8.5).font('Helvetica').fillColor('#a5b4fc').text(settings.company_tagline || '', left + 18, y + 45, { width: 280 });
  doc.fontSize(8).fillColor('#cbd5e1').text(settings.company_address || '', left + 18, y + 62, { width: 300 });
  doc.fontSize(17).font('Helvetica-Bold').fillColor('#5eead4').text('NOTA', left + 390, y + 18, { width: 105, align: 'right' });
  doc.fontSize(9).font('Helvetica-Bold').fillColor('#ffffff').text(order.no_nota, left + 330, y + 45, { width: 165, align: 'right' });
  doc.fontSize(7.5).font('Helvetica').fillColor('#cbd5e1').text(`${settings.company_phone || ''}  |  ${settings.company_email || ''}`, left + 300, y + 64, { width: 195, align: 'right' });
  y += 108;

  // Status pill
  const isPaid = order.payment_status === 'lunas';
  const pillColor = isPaid ? COLORS.green : order.payment_status === 'dp' ? COLORS.amber : COLORS.red;
  const pillText = statusText(order);
  const pillW = doc.widthOfString(pillText) + 18;
  doc.roundedRect(left, y, pillW, 20, 10).fill(pillColor);
  doc.fillColor('#ffffff').fontSize(7.5).font('Helvetica-Bold').text(pillText, left + 9, y + 6.5);
  doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8).text(`Dibuat: ${String(order.created_at).slice(0, 10)}    Jatuh tempo: ${order.due_date || '-'}`, left + 120, y + 6, { width: W - 120, align: 'right' });
  y += 34;

  // Customer + meta cards
  const cardW = (W - 12) / 2;
  doc.roundedRect(left, y, cardW, 88, 6).fillAndStroke(COLORS.soft, COLORS.line);
  doc.fillColor(COLORS.muted).fontSize(7).font('Helvetica-Bold').text('DITUJUKAN KEPADA', left + 12, y + 12);
  doc.fillColor(COLORS.ink).fontSize(11).text(order.customer_name || '-', left + 12, y + 24, { width: cardW - 24 });
  doc.fontSize(8).font('Helvetica').fillColor('#334155');
  const custLines = [order.customer_company, order.customer_phone, order.customer_address].filter(Boolean);
  let cy = y + 42;
  for (const line of custLines) {
    doc.text(String(line), left + 12, cy, { width: cardW - 24, height: 12, ellipsis: true });
    cy += 12;
  }

  const rx = left + cardW + 12;
  doc.roundedRect(rx, y, cardW, 88, 6).fillAndStroke(COLORS.soft, COLORS.line);
  doc.fillColor(COLORS.muted).fontSize(7).font('Helvetica-Bold').text('RINGKASAN ORDER', rx + 12, y + 12);
  const meta = [
    ['Status produksi', String(order.status).replaceAll('_', ' ')],
    ['Pembayaran', order.payment_status.replaceAll('_', ' ')],
    ['Prioritas', order.priority],
    ['Deadline', order.deadline || '-'],
  ];
  let my = y + 26;
  for (const [label, value] of meta) {
    doc.fillColor(COLORS.muted).fontSize(7.5).font('Helvetica').text(label, rx + 12, my);
    doc.fillColor(COLORS.ink).fontSize(8).font('Helvetica-Bold').text(String(value), rx + 95, my, { width: cardW - 107, align: 'right' });
    my += 14;
  }
  y += 104;

  // Items table
  doc.fillColor(COLORS.ink).fontSize(9).font('Helvetica-Bold').text('RINCIAN ITEM', left, y);
  y += 16;
  doc.rect(left, y, W, 20).fill('#e2e8f0');
  doc.fillColor('#334155').fontSize(7.5).font('Helvetica-Bold');
  doc.text('ITEM', left + 8, y + 6.5, { width: 245 });
  doc.text('UKURAN', left + 255, y + 6.5, { width: 80 });
  doc.text('QTY', left + 338, y + 6.5, { width: 35, align: 'right' });
  doc.text('HARGA', left + 378, y + 6.5, { width: 62, align: 'right' });
  doc.text('SUBTOTAL', left + 445, y + 6.5, { width: 62, align: 'right' });
  y += 20;

  const items = order.items || [];
  for (const [index, item] of items.entries()) {
    const size = Number(item.width_m) > 0
      ? `${Number(item.width_m)} x ${Number(item.height_m)} m`
      : '-';
    const title = item.name || 'Item';
    const fin = item.finishing_name ? `Finishing: ${item.finishing_name}` : '';
    const note = item.notes ? String(item.notes) : '';
    const rowH = 30 + (fin ? 9 : 0) + (note ? 9 : 0);
    if (y + rowH > 700) {
      doc.addPage();
      y = 40;
    }
    if (index % 2 === 1) doc.rect(left, y, W, rowH).fill('#f8fafc');
    doc.fillColor(COLORS.ink).fontSize(8).font('Helvetica-Bold').text(title, left + 8, y + 7, { width: 240, ellipsis: true });
    doc.fillColor(COLORS.muted).fontSize(6.8).font('Helvetica').text(`#${item.id} • ${item.product_category === 'satuan' ? 'satuan' : 'meteran'}`, left + 8, y + 18);
    doc.fillColor(COLORS.ink).fontSize(8).font('Helvetica').text(size, left + 255, y + 9, { width: 80 });
    doc.text(String(item.qty), left + 338, y + 9, { width: 35, align: 'right' });
    doc.text(rp(item.unit_price), left + 378, y + 9, { width: 62, align: 'right' });
    doc.font('Helvetica-Bold').text(rp(item.subtotal), left + 445, y + 9, { width: 62, align: 'right' });
    let lineY = y + 20;
    if (fin) {
      doc.font('Helvetica').fontSize(6.8).fillColor(COLORS.muted).text(fin, left + 8, lineY, { width: 300 });
      lineY += 9;
    }
    if (note) {
      doc.font('Helvetica-Oblique').fontSize(6.8).fillColor(COLORS.muted).text(`Catatan: ${note}`, left + 8, lineY, { width: 300 });
    }
    doc.moveTo(left, y + rowH).lineTo(left + W, y + rowH).strokeColor(COLORS.line).lineWidth(0.5).stroke();
    y += rowH;
  }

  y += 14;

  // Totals (right) + QR & Barcode (left)
  const qrTop = y;
  const notaQr = dataBuffer(order.qrcodes?.nota);
  const selfQr = dataBuffer(order.qrcodes?.self);
  if (notaQr) {
    doc.image(notaQr, left, qrTop, { width: 58 });
    doc.fillColor(COLORS.muted).fontSize(6.5).font('Helvetica').text('Scan verifikasi', left, qrTop + 61, { width: 64 });
  }
  if (selfQr) {
    doc.image(selfQr, left + 70, qrTop, { width: 58 });
    doc.fillColor(COLORS.muted).fontSize(6.5).text('Portal pelanggan\n(ACC & tagihan)', left + 70, qrTop + 61, { width: 76 });
  }
  drawPdfCode128(doc, order.no_nota, left + 150, qrTop, 138, 42);

  const boxX = left + 300;
  const boxW = W - 300;
  const rows = [
    ['Subtotal', rp(order.subtotal)],
    ...(Number(order.discount) > 0 ? [['Diskon', `- ${rp(order.discount)}`]] : []),
    ...(Number(order.tax_amount) > 0 ? [['Pajak', rp(order.tax_amount)]] : []),
    ['Total', rp(order.total)],
    ['Sudah dibayar', rp(order.paid)],
    ['Sisa tagihan', rp(Number(order.total) - Number(order.paid))],
  ];
  let ty = qrTop;
  for (const [label, value] of rows) {
    const strong = label === 'Total' || label === 'Sisa tagihan';
    if (label === 'Total') {
      doc.moveTo(boxX, ty).lineTo(boxX + boxW, ty).strokeColor(COLORS.line).stroke();
      ty += 5;
    }
    doc.fillColor(strong ? COLORS.ink : COLORS.muted).fontSize(strong ? 9 : 8).font(strong ? 'Helvetica-Bold' : 'Helvetica').text(label, boxX, ty, { width: 110 });
    doc.fillColor(strong ? COLORS.ink : '#334155').text(value, boxX + 110, ty, { width: boxW - 110, align: 'right' });
    ty += 15;
  }
  doc.roundedRect(boxX, ty + 2, boxW, 26, 5).fill(isPaid ? '#ecfdf5' : '#fff7ed');
  doc.fillColor(isPaid ? COLORS.green : COLORS.amber).fontSize(9).font('Helvetica-Bold').text(isPaid ? 'PEMBAYARAN LUNAS' : `SISA ${rp(Number(order.total) - Number(order.paid))}`, boxX + 10, ty + 10, { width: boxW - 20, align: 'center' });

  y = Math.max(ty + 44, qrTop + 92);

  // Payment history
  if (order.payments?.length) {
    y += 6;
    doc.fillColor(COLORS.ink).fontSize(8).font('Helvetica-Bold').text('RIWAYAT PEMBAYARAN', left, y);
    y += 13;
    for (const payment of order.payments.slice(0, 6)) {
      if (y > 740) break;
      doc.fillColor(COLORS.muted).fontSize(7.5).font('Helvetica').text(`${String(payment.date).slice(0, 10)} • ${payment.method}${payment.note ? ' • ' + payment.note : ''}`, left, y, { width: 320 });
      doc.fillColor(COLORS.ink).fontSize(7.5).font('Helvetica-Bold').text(rp(payment.amount), left + 360, y, { width: 155, align: 'right' });
      y += 13;
    }
  }

  // Footer
  const footY = 780;
  doc.moveTo(left, footY).lineTo(left + W, footY).strokeColor(COLORS.line).stroke();
  doc.fillColor(COLORS.muted).fontSize(7).font('Helvetica');
  doc.text(settings.company_bank || '', left, footY + 8, { width: 270 });
  doc.text('Nota ini sah tanpa tanda tangan. Simpan sebagai bukti transaksi.', left, footY + 20, { width: 270 });
  doc.font('Helvetica-Bold').fillColor(COLORS.ink).fontSize(7.5).text(settings.company_name || 'Reffo Digital Printing', left + 350, footY + 8, { width: 165, align: 'right' });
  doc.font('Helvetica').fillColor(COLORS.muted).fontSize(7).text(settings.company_phone || '', left + 350, footY + 20, { width: 165, align: 'right' });

  doc.end();
  return doc;
}

export function streamNotaPdf(order, settings, res) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${order.no_nota.replace(/[^\w-]/g, '_')}.pdf"`);
  const doc = buildNotaPdfDoc(order, settings);
  doc.pipe(res);
}

export function generateNotaPdfBuffer(order, settings) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const doc = buildNotaPdfDoc(order, settings);
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
}
