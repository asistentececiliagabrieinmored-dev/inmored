import { lineaDeTiempo, formatearFecha } from '../lib/historialCaptacion';

// Historial de rondas de una solicitud de captación: cada devolución de la
// aprobadora y cada reenvío del asesor, en orden.
export default function HistorialRevision({ observaciones, reenvios }) {
  const eventos = lineaDeTiempo(observaciones, reenvios);
  if (eventos.length === 0) return null;

  return (
    <div>
      {eventos.map((e) => {
        const esDevolucion = e.tipo === 'devolucion';
        return (
          <div
            key={`${e.tipo}-${e.id}`}
            style={{
              borderLeft: `3px solid ${esDevolucion ? '#b58900' : '#1c6434'}`,
              padding: '4px 0 4px 10px',
              margin: '0 0 10px',
              fontSize: 13,
              color: '#444',
            }}
          >
            <div>
              <b>Ronda {e.ronda}</b> — {esDevolucion ? 'Devuelta por ' : 'Corregida y reenviada por '}
              {esDevolucion ? e.gerente?.nombre || 'la aprobadora' : e.asesor?.nombre || 'el asesor'} ·{' '}
              {formatearFecha(e.fecha)}
            </div>
            {esDevolucion && <div style={{ whiteSpace: 'pre-wrap' }}>{e.observacion}</div>}
            {!esDevolucion && e.comentario && (
              <div style={{ whiteSpace: 'pre-wrap' }}>Comentario del asesor: {e.comentario}</div>
            )}
          </div>
        );
      })}
    </div>
  );
}
