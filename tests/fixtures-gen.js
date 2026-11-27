/* مولد ملفات اختبار حقيقية: PDF بصفحتين، DOCX، وEPUB بنص عربي */
const JSZip = require('jszip');
const fs = require('fs');
const path = require('path');

/* PDF صالح بسيط بصفحتين ونص إنجليزي (استخراج Unicode يعمل بالآلية نفسها للعربية) */
function makePdfPages(pageTexts) {
  const n = pageTexts.length;
  const objects = [];
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageTexts.map((_, i) => (3 + i * 2) + ' 0 R').join(' ')}] /Count ${n} >>`;
  pageTexts.forEach((text, i) => {
    const pageObj = 3 + i * 2;
    const contObj = pageObj + 1;
    objects[pageObj] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contObj} 0 R /Resources << /Font << /F1 ${3 + n * 2} 0 R >> >> >>`;
    objects[contObj] = { stream: text ? `BT /F1 12 Tf 72 700 Td (${text}) Tj ET` : '' };
  });
  objects[3 + n * 2] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';

  let out = '%PDF-1.4\n';
  const offsets = [];
  for (let i = 1; i < objects.length; i++) {
    offsets[i] = out.length;
    const o = objects[i];
    if (typeof o === 'string') {
      out += `${i} 0 obj\n${o}\nendobj\n`;
    } else {
      const body = Buffer.byteLength(o.stream, 'utf8');
      out += `${i} 0 obj\n<< /Length ${body} >>\nstream\n${o.stream}\nendstream\nendobj\n`;
    }
  }
  const xrefPos = out.length;
  out += `xref\n0 ${objects.length}\n`;
  out += '0000000000 65535 f \n';
  for (let i = 1; i < objects.length; i++) {
    out += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  }
  out += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(out, 'utf8');
}

/* DOCX حقيقي بنص عربي */
function makePdf() {
  return makePdfPages(['Page one content hello', 'Page two content world']);
}

/* DOCX بلا أي نص (فقرات فارغة فقط) — لمحاكاة ملف لا يحتوي نصاً */
async function makeEmptyDocx() {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`);
  zip.folder('_rels').file('.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`);
  zip.folder('word').file('document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
<w:p/>
<w:p/>
<w:p/>
</w:body></w:document>`);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

async function makeDocx() {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`);
  zip.folder('_rels').file('.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`);
  const p = t => `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
  zip.folder('word').file('document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
${p('باب فضل العلم وأهله')}
${p('قال العلماء إن طلب العلم فرض على كل مسلم، وبه ترفع درجات أهله في الآخرة.')}
${p('ومن فوائد العلم أنه يورث الخشية والوقار، ويهدي صاحبه إلى سلوك الأنفع طريق.')}
</w:body></w:document>`);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

/* EPUB حقيقي بفصلين عربيين */
async function makeEpub() {
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.folder('META-INF').file('container.xml', `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`);
  zip.folder('OEBPS').file('content.opf', `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>كتاب الاختبار</dc:title></metadata>
<manifest>
<item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
<item id="ch2" href="ch2.xhtml" media-type="application/xhtml+xml"/>
<item id="css" href="style.css" media-type="text/css"/>
</manifest>
<spine><itemref idref="ch1"/><itemref idref="ch2"/></spine>
</package>`);
  const page = title => `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>${title}</title></head><body>
<h1>${title}</h1><p>${'نص عربي للاختبار. '.repeat(120)}</p>
</body></html>`;
  zip.folder('OEBPS').file('ch1.xhtml', page('الفصل الأول: في فضل العلم'));
  zip.folder('OEBPS').file('ch2.xhtml', page('الفصل الثاني: في خشية الله'));
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

(async () => {
  const dir = path.join(__dirname, 'fixtures');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'test-book.pdf'), makePdf());
  fs.writeFileSync(path.join(dir, 'scanned-book.pdf'), makePdfPages(['', '', '']));
  fs.writeFileSync(path.join(dir, 'partial-book.pdf'), makePdfPages(['Page one content hello', '', '']));
  fs.writeFileSync(path.join(dir, 'empty-book.docx'), await makeEmptyDocx());
  fs.writeFileSync(path.join(dir, 'test-book.docx'), await makeDocx());
  fs.writeFileSync(path.join(dir, 'test-book.epub'), await makeEpub());
  console.log('✔ أُنشئت ملفات الاختبار في tests/fixtures');
})();
