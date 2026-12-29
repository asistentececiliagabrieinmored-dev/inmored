// Arma en el navegador el PDF de un inmueble con los datos del asesor en la
// carátula. Sin marca: ver el aviso de lib/catalogo.js.
import { detalleInmueble } from './catalogo';

const ANCHO = 210;
const ALTO = 297;
const MARGEN = 18;
const UTIL = ANCHO - MARGEN * 2;
const AZUL = [6, 65, 106];
const TINTA = [23, 35, 46];
const LADO_MAXIMO = 1300;

// Las letras del PDF no tienen emojis: se cambian por viñetas o se quitan.
function textoPlano(texto) {
  return (texto || '')
    .replace(/[✅✔✨]\uFE0F?/gu, '• ')
    .replace(/↔\uFE0F?/gu, '- ')
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D⬇]/gu, '')
    .replace(/[^\x20-\x7e\xa0-\xff•–—\n]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/^ +/gm, '')
    .replace(/(• )+/g, '• ')
    .replace(/ ;/g, ';')
    .replace(/ *• *$/gm, '');
}

async function prepararImagen(url) {
  const respuesta = await fetch(url);
  if (!respuesta.ok) throw new Error(`Imagen no disponible (${respuesta.status})`);
  const direccion = URL.createObjectURL(await respuesta.blob());
  try {
    const img = new Image();
    img.src = direccion;
    await img.decode();
    const escala = Math.min(1, LADO_MAXIMO / Math.max(img.naturalWidth, img.naturalHeight));
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.round(img.naturalWidth * escala);
    lienzo.height = Math.round(img.naturalHeight * escala);
    const ctx = lienzo.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, lienzo.width, lienzo.height);
    ctx.drawImage(img, 0, 0, lienzo.width, lienzo.height);
    return { datos: lienzo.toDataURL('image/jpeg', 0.84), ancho: lienzo.width, alto: lienzo.height };
  } finally {
    URL.revokeObjectURL(direccion);
  }
}

async function prepararImagenes(urls) {
  const listas = [];
  for (let i = 0; i < urls.length; i += 4) {
    listas.push(...(await Promise.all(urls.slice(i, i + 4).map(prepararImagen))));
  }
  return listas;
}

export async function generarPdf(inmueble, asesor) {
  const [{ jsPDF }, imagenes] = await Promise.all([import('jspdf'), prepararImagenes(inmueble.imagenes)]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });

  const encajar = (img, x, y, w, h) => {
    const k = Math.min(w / img.ancho, h / img.alto);
    const a = img.ancho * k;
    const b = img.alto * k;
    doc.addImage(img.datos, 'JPEG', x + (w - a) / 2, y + (h - b) / 2, a, b, undefined, 'FAST');
  };
  const fuente = (peso, tamano, color) => {
    doc.setFont('helvetica', peso);
    doc.setFontSize(tamano);
    doc.setTextColor(...color);
  };
  // Achica la letra hasta que la línea entre a lo ancho.
  const lineaAjustada = (texto, peso, tamano, color, y) => {
    fuente(peso, tamano, color);
    let t = tamano;
    while (doc.getTextWidth(texto) > UTIL && t > 9) doc.setFontSize(--t);
    doc.text(texto, MARGEN, y);
  };
  const nuevaPagina = (titulo) => {
    doc.addPage();
    fuente('bold', 19, AZUL);
    doc.text(titulo, MARGEN, 24);
    return 36;
  };

  const nombre = textoPlano(asesor.nombre).trim() || 'Asesor inmobiliario';
  const empresa = textoPlano(asesor.empresa).trim();
  const telefono = textoPlano(asesor.telefono).trim();
  doc.setProperties({ title: inmueble.nombre, author: nombre });

  // Carátula
  doc.setFillColor(...AZUL);
  doc.rect(0, 0, ANCHO, ALTO, 'F');
  fuente('bold', 25, [255, 255, 255]);
  const titulo = doc.splitTextToSize(textoPlano(inmueble.nombre), UTIL).slice(0, 3);
  doc.text(titulo, MARGEN, 26);
  let y = 26 + titulo.length * 10;
  lineaAjustada(textoPlano(detalleInmueble(inmueble)), 'normal', 14, [255, 255, 255], y);
  if (imagenes[0]) encajar(imagenes[0], MARGEN, y + 8, UTIL, 224 - y);
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 242, ANCHO, 55, 'F');
  y = 259;
  lineaAjustada(nombre, 'bold', 23, AZUL, y);
  if (empresa) {
    y += 9;
    lineaAjustada(empresa, 'normal', 15, TINTA, y);
  }
  lineaAjustada(`Tel. ${telefono}`, 'bold', 17, TINTA, y + 10);

  // Descripción
  const descripcion = textoPlano(inmueble.texto).trim();
  if (descripcion) {
    y = nuevaPagina('Descripción');
    fuente('normal', 12.5, TINTA);
    for (const parrafo of descripcion.split('\n')) {
      if (!parrafo.trim()) {
        y += 3.5;
        continue;
      }
      for (const renglon of doc.splitTextToSize(parrafo, UTIL)) {
        if (y > 275) {
          y = nuevaPagina('Descripción');
          fuente('normal', 12.5, TINTA);
        }
        doc.text(renglon, MARGEN, y);
        y += 6.8;
      }
    }
  }

  // Fotografías: cuatro por página
  imagenes.slice(1).forEach((img, i) => {
    const lugar = i % 4;
    if (lugar === 0) nuevaPagina('Fotografías');
    encajar(img, MARGEN + (lugar % 2) * 89, 34 + Math.floor(lugar / 2) * 122, 85, 117);
  });

  const total = doc.getNumberOfPages();
  const pie = [nombre, empresa, telefono].filter(Boolean).join('  ·  ');
  for (let i = 2; i <= total; i++) {
    doc.setPage(i);
    fuente('normal', 9.5, [74, 88, 102]);
    doc.text(pie, MARGEN, 288);
    doc.text(`${i} / ${total}`, ANCHO - MARGEN, 288, { align: 'right' });
  }
  return doc.output('blob');
}
