'use client';
import { useState } from 'react';
import { api } from '../client';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  async function submit(action: 'login' | 'register') {
    setError('');
    try {
      await api('/api/auth', { method: 'POST', body: { action, email, password } });
      location.href = '/';
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <form className="card login" onSubmit={(e) => { e.preventDefault(); submit('login'); }}>
      <div className="brand">VO Router</div>
      <h2>Sign in</h2>
      <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
      <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required /></label>
      <div className="row">
        <button type="submit">Sign in</button>
        <button type="button" className="plain" onClick={() => submit('register')}>Sign up</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
