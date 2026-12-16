import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../lib/supabaseClient';

// Dominio interno para cuentas sin correo real (ej. "asistente" -> asistente@inmored.local).
const DOMINIO_INTERNO = 'inmored.local';

function aCorreo(texto) {
  const limpio = texto.trim().toLowerCase();
  return limpio.includes('@') ? limpio : `${limpio}@${DOMINIO_INTERNO}`;
}

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  // Si ya hay sesión abierta, directo al Inicio.
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) router.replace('/inicio');
    });
  }, [router]);

  async function handleLogin(e) {
    e.preventDefault();
    setError('');
    setLoading(true);

    const { error } = await supabase.auth.signInWithPassword({
      email: aCorreo(email),
      password,
    });

    setLoading(false);

    if (error) {
      setError('Usuario o contraseña incorrectos.');
      return;
    }

    // Al iniciar sesión siempre se entra por el Inicio.
    router.replace('/inicio');
  }

  return (
    <div className="login-box">
      <h1>InmoRed</h1>
      <form onSubmit={handleLogin}>
        {error && <p className="error-text">{error}</p>}
        <input
          type="text"
          placeholder="Correo o usuario"
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <input
          type="password"
          placeholder="Contraseña"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <button type="submit" disabled={loading}>
          {loading ? 'Ingresando...' : 'Ingresar'}
        </button>
      </form>
    </div>
  );
}
