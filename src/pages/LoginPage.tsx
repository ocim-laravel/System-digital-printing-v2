import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, Sparkles, Zap } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { ROLE_LABEL } from '../lib/format';

const DEMO = [
  { role: 'super_admin', email: 'superadmin@reffo.id', password: 'admin123' },
  { role: 'owner', email: 'owner@reffo.id', password: 'owner123' },
  { role: 'admin', email: 'admin@reffo.id', password: 'admin123' },
  { role: 'desainer', email: 'designer@reffo.id', password: 'designer123' },
  { role: 'operator_cetak', email: 'operator@reffo.id', password: 'operator123' },
  { role: 'finishing', email: 'finishing@reffo.id', password: 'finishing123' },
  { role: 'advertising', email: 'advertising@reffo.id', password: 'advertising123' },
];

export default function LoginPage() {
  const { login, user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [email, setEmail] = useState('admin@reffo.id');
  const [password, setPassword] = useState('admin123');
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [company, setCompany] = useState('Reffo Digital Printing');

  useEffect(() => {
    if (user) navigate('/', { replace: true });
  }, [user, navigate]);

  useEffect(() => {
    api<{ company_name?: string }>('/api/public/settings').then((data) => {
      if (data.company_name) setCompany(data.company_name);
    }).catch(() => {});
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password);
      toast.success('Selamat datang', 'Anda berhasil masuk ke sistem.');
      navigate('/');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <section className="login-visual">
        <div className="login-orb orb-a" />
        <div className="login-orb orb-b" />
        <div className="login-brand">
          <div className="brand-mark large"><span>R</span></div>
          <div><strong>{company}</strong><span>Production Management System</span></div>
        </div>
        <div className="login-copy">
          <span className="login-eyebrow"><Sparkles size={14} /> Satu alur, semua divisi</span>
          <h1>Dari desain<br />hingga <em>siap diambil.</em></h1>
          <p>Kelola order, ACC desain, produksi cetak, finishing, tagihan, dan pelanggan dalam satu sistem yang ringan dan realtime.</p>
          <div className="login-flow">
            <div><b>01</b><span>Order</span></div><i />
            <div><b>02</b><span>Desain</span></div><i />
            <div><b>03</b><span>Cetak</span></div><i />
            <div><b>04</b><span>Finishing</span></div><i />
            <div><b>05</b><span>Selesai</span></div>
          </div>
          <div className="login-stats">
            <div><strong>7</strong><span>Divisi terintegrasi</span></div>
            <div><strong>Realtime</strong><span>Notifikasi & progress</span></div>
            <div><strong>QR + PDF</strong><span>Nota digital A4</span></div>
          </div>
        </div>
        <div className="login-footnote"><ShieldCheck size={15} /> Akses sesuai peran & divisi. Data produksi tercatat rapi.</div>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <div className="login-card-head">
            <span className="badge badge-teal"><Zap size={12} /> Reffo Production</span>
            <h2>Masuk ke dashboard</h2>
            <p>Gunakan akun divisi Anda untuk melanjutkan.</p>
          </div>
          <form onSubmit={submit} className="login-form">
            <label className="field">
              <span className="field-label">Email</span>
              <div className="input-icon"><Mail size={17} /><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nama@reffo.id" required autoComplete="username" /></div>
            </label>
            <label className="field">
              <span className="field-label">Password</span>
              <div className="input-icon has-eye">
                <LockKeyhole size={17} />
                <input className="input" type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" required autoComplete="current-password" />
                <button type="button" className="input-eye" onClick={() => setShow((v) => !v)} aria-label={show ? 'Sembunyikan' : 'Tampilkan'}>
                  {show ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </label>
            {error && <div className="form-error">{error}</div>}
            <button className="btn btn-primary btn-lg login-submit" disabled={loading}>
              {loading ? 'Memproses...' : <>Masuk ke Sistem <ArrowRight size={17} /></>}
            </button>
          </form>

          <div className="login-demo">
            <div className="login-demo-title"><span>Akun demo</span><i /></div>
            <div className="demo-grid">
              {DEMO.map((item) => (
                <button
                  key={item.role}
                  type="button"
                  className={`demo-chip ${email === item.email ? 'active' : ''}`}
                  onClick={() => { setEmail(item.email); setPassword(item.password); setError(''); }}
                >
                  <strong>{ROLE_LABEL[item.role]}</strong>
                  <span>{item.email.split('@')[0]}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
        <p className="login-copyright">© 2026 {company}. Sistem manajemen produksi internal.</p>
      </section>
    </div>
  );
}
