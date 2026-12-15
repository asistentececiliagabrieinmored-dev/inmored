import { useRouter } from 'next/router';
import FormularioSolicitudCaptacion from '../../../components/FormularioSolicitudCaptacion';

// El asesor corrige una solicitud de captación DEVUELTA por la aprobadora y
// la reenvía a revisión. Mismo formulario que la solicitud nueva, con la
// observación de la aprobadora arriba.
export default function CorregirSolicitud() {
  const router = useRouter();
  const { id } = router.query;
  if (!id) return null;
  return <FormularioSolicitudCaptacion key={id} solicitudId={Number(id)} />;
}
