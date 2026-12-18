import { useEffect, useState } from 'react';
import { enlaceSeguro, idYoutube } from '../lib/videoEnlace';
import estilos from '../styles/RedesSociales.module.css';

// Muestra el video de un inmueble: si es de YouTube, la miniatura (al tocarla se
// reproduce ahí mismo) y el botón "Abrir video"; con otro enlace, solo el botón.
export default function VideoInmueble({ enlace, titulo }) {
  const [reproduciendo, setReproduciendo] = useState(false);
  const url = enlaceSeguro(enlace);
  const youtubeId = idYoutube(enlace);

  useEffect(() => setReproduciendo(false), [enlace]);

  if (!url) return null;

  return (
    <>
      {youtubeId && (
        <div className={estilos.videoMarco}>
          {reproduciendo ? (
            <iframe
              src={`https://www.youtube.com/embed/${youtubeId}?autoplay=1&playsinline=1`}
              title={`Video de ${titulo || 'inmueble'}`}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          ) : (
            <button
              type="button"
              className={estilos.videoMiniatura}
              onClick={() => setReproduciendo(true)}
              aria-label={`Reproducir video de ${titulo || 'inmueble'}`}
            >
              <img src={`https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`} alt="" loading="lazy" />
              <span className={estilos.videoPlay}>
                <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M8 5v14l11-7z" />
                </svg>
              </span>
            </button>
          )}
        </div>
      )}
      <a href={url} target="_blank" rel="noopener noreferrer" className={`${estilos.btnChico} ${estilos.btnVideo}`}>
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" />
        </svg>
        Abrir video
      </a>
    </>
  );
}
