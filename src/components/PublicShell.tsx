import React from 'react';
import { Mail, MapPin, Phone, ShieldCheck } from 'lucide-react';

export interface CompanyInfo {
  name?: string;
  tagline?: string;
  address?: string;
  phone?: string;
  email?: string;
}

export default function PublicShell({
  company, children, wide = false,
}: { company: CompanyInfo; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="public-app">
      <header className="public-header">
        <div className={`public-header-inner ${wide ? 'wide' : ''}`}>
          <div className="public-brand">
            <div className="public-logo">R</div>
            <div>
              <strong>{company.name || 'Reffo Digital Printing'}</strong>
              <span>{company.tagline || 'Digital Printing & Advertising'}</span>
            </div>
          </div>
          <div className="public-contact">
            {company.phone && <span><Phone size={14} /> {company.phone}</span>}
            {company.email && <span><Mail size={14} /> {company.email}</span>}
          </div>
        </div>
      </header>

      <main className={`public-main ${wide ? 'wide' : ''}`}>{children}</main>

      <footer className="public-footer">
        <div className={`public-footer-inner ${wide ? 'wide' : ''}`}>
          <div>
            <strong>{company.name || 'Reffo Digital Printing'}</strong>
            {company.address && <span><MapPin size={13} /> {company.address}</span>}
          </div>
          <div className="public-footer-note"><ShieldCheck size={14} /> Halaman aman & terhubung langsung dengan sistem produksi.</div>
        </div>
      </footer>
    </div>
  );
}
