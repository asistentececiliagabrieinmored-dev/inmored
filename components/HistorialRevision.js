import { recorridoSolicitud, formatearFecha, textoDias } from '../lib/historialCaptacion';

// Recorrido de una solicitud de captación: cada envío, devolución, reenvío y
// cierre, y entre ellos cuántos días estuvo en la bandeja de cada persona.

const COLORES = {
  envio: '#06416A',
  devolucion: '#b58900',
  reenvio: '#1c6434',
  aprobado: '#1c6434',
  rechazado: '#b3261e',
};

function tituloEvento(e) {
  switch (e.tipo) {
    case 'envio':
      return `Enviada por ${e.quien || 'el asesor'}`;
    case 'devolucion':
      return `Devuelta por ${e.gerente?.nombre || 'la aprobadora'} · ronda ${e.ronda}`;
    case 'reenvio':
      return `Corregida y reenviada por ${e.asesor?.nombre || 'el asesor'} · ronda ${e.ronda}`;
    case 'aprobado':
      return 'Aprobada';
    case 'rechazado':
      return 'Rechazada';
    default:
      return e.tipo;
  }
}

function textoTramo(t) {
  if (t.actual) {
    return `En bandeja de ${t.quien} · ${t.dias === 0 ? 'desde hoy' : `hace ${textoDias(t.dias)}`}`;
  }
  if (t.dias == null) return `Estuvo en bandeja de ${t.quien}`;
  return `${t.dias === 0 ? 'Menos de 1 día' : textoDias(t.dias)} en bandeja de ${t.quien}`;
}

// Etiqueta corta para las tarjetas: "En bandeja de Cecilia · hace 3 días".
export function EtiquetaBandeja({ bandeja }) {
  if (!bandeja) return null;
  return (
    <span
      className="badge"
      style={{ background: '#eef1f4', color: '#33475b', fontWeight: 600, height: 'auto', padding: '3px 10px' }}
    >
      En bandeja de: {bandeja.quien} · {bandeja.dias === 0 ? 'desde hoy' : `hace ${textoDias(bandeja.dias)}`}
    </span>
  );
}

export default function HistorialRevision({
  solicitud,
  observaciones,
  reenvios,
  nombreAsesor,
  nombreAprobadora = 'Gerente de operaciones',
  fechaCierre = null,
}) {
  if (!solicitud) return null;
  const { pasos } = recorridoSolicitud({
    solicitud,
    observaciones,
    reenvios,
    nombreAsesor: nombreAsesor || 'el asesor',
    nombreAprobadora,
    fechaCierre,
  });

  return (
    <div style={{ position: 'relative', paddingLeft: 18 }}>
      <div style={{ position: 'absolute', left: 5, top: 6, bottom: 6, width: 2, background: '#d6dee6' }} />
      {pasos.map((p, i) => {
        if (p.clase === 'tramo') {
          return (
            <div
              key={`t-${i}`}
              style={{
                margin: '2px 0 10px',
                fontSize: 12,
                color: p.actual ? '#06416A' : '#6b7785',
                fontWeight: p.actual ? 700 : 400,
                fontStyle: p.actual ? 'normal' : 'italic',
              }}
            >
              ⏱ {textoTramo(p)}
            </div>
          );
        }
        const color = COLORES[p.tipo] || '#06416A';
        return (
          <div key={`e-${i}`} style={{ position: 'relative', margin: '0 0 4px', fontSize: 13, color: '#333' }}>
            <span
              style={{
                position: 'absolute',
                left: -18,
                top: 4,
                width: 12,
                height: 12,
                borderRadius: 6,
                background: color,
                border: '2px solid white',
                boxShadow: `0 0 0 1px ${color}`,
              }}
            />
            <div>
              <b style={{ color }}>{tituloEvento(p)}</b>
              {p.fecha && <span style={{ color: '#666' }}> · {formatearFecha(p.fecha)}</span>}
            </div>
            {p.tipo === 'devolucion' && p.observacion && (
              <div style={{ whiteSpace: 'pre-wrap', marginTop: 2 }}>{p.observacion}</div>
            )}
            {p.tipo === 'reenvio' && p.comentario && (
              <div style={{ whiteSpace: 'pre-wrap', marginTop: 2 }}>Comentario: {p.comentario}</div>
            )}
            {p.tipo === 'rechazado' && solicitud.motivo_rechazo && (
              <div style={{ whiteSpace: 'pre-wrap', marginTop: 2 }}>Motivo: {solicitud.motivo_rechazo}</div>
            )}
          </div>
        );
      })}
    </div>
  );
}
