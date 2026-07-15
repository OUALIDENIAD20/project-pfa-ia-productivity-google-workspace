import React from 'react';
import {
  User, Shield, Bell, Globe, Database, Zap,
  LogOut, Mail, Calendar, FileText, Check,
} from 'lucide-react';

// ─── Données utilisateur ──────────────────────────────────────────────────────
const USER = {
  name: 'Souhaila Belaidi',
  initials: 'SB',
  email: 'project.souha@gmail.com',
  role: 'Planificatrice Stratégique',
  timezone: 'Casablanca / Maroc (UTC+1)',
  language: 'Français',
};

// ─── Nav items ────────────────────────────────────────────────────────────────
const NAV = [
  { label: 'Profil',        icon: User,     active: true  },
  { label: 'Sécurité',      icon: Shield,   active: false },
  { label: 'Notifications', icon: Bell,     active: false },
  { label: 'Langue',        icon: Globe,    active: false },
  { label: 'Intégrations',  icon: Database, active: false },
];

// ─── Stat card ────────────────────────────────────────────────────────────────
function StatCard({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div style={{
      background: 'white', borderRadius: 16,
      border: '1px solid #e2e8f0', padding: '16px 20px',
      display: 'flex', flexDirection: 'column', gap: 4,
    }}>
      <p style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 1, margin: 0 }}>{label}</p>
      <p style={{ fontSize: 15, fontWeight: 700, color, margin: 0 }}>{value}</p>
    </div>
  );
}

// ─── Integration row ─────────────────────────────────────────────────────────
function IntegrationRow({ icon: Icon, label, connected, color }: {
  icon: React.ElementType; label: string; connected: boolean; color: string;
}) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '16px 24px', borderBottom: '1px solid #f8f9fb',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <div style={{
          width: 38, height: 38, borderRadius: 10,
          background: color + '15', display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Icon size={18} color={color} />
        </div>
        <div>
          <p style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', margin: 0 }}>{label}</p>
          <p style={{ fontSize: 12, color: connected ? '#10b981' : '#94a3b8', margin: '2px 0 0', fontWeight: 500 }}>
            {connected ? 'Connecté' : 'Non connecté'}
          </p>
        </div>
      </div>
      {connected && (
        <span style={{
          display: 'flex', alignItems: 'center', gap: 5,
          background: '#f0fdf4', color: '#10b981', border: '1px solid #bbf7d0',
          borderRadius: 20, padding: '4px 12px', fontSize: 12, fontWeight: 700,
        }}>
          <Check size={12} /> Actif
        </span>
      )}
    </div>
  );
}

// ─── Section card ─────────────────────────────────────────────────────────────
function SectionCard({ title, icon: Icon, children }: {
  title: string; icon: React.ElementType; children: React.ReactNode;
}) {
  return (
    <div style={{
      background: 'white', borderRadius: 20,
      border: '1px solid #e2e8f0',
      boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
      overflow: 'hidden',
    }}>
      <div style={{
        padding: '20px 24px', borderBottom: '1px solid #f1f5f9',
        display: 'flex', alignItems: 'center', gap: 12,
      }}>
        <div style={{
          width: 36, height: 36, borderRadius: 10,
          background: '#1a355710', display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Icon size={17} color="#1a3557" />
        </div>
        <h3 style={{ fontSize: 15, fontWeight: 700, color: '#1e293b', margin: 0 }}>{title}</h3>
      </div>
      {children}
    </div>
  );
}

// ─── Field row ────────────────────────────────────────────────────────────────
function FieldRow({ label, value }: { label: string; value: string }) {
  return (
    <div style={{
      padding: '16px 24px', borderBottom: '1px solid #f8f9fb',
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    }}>
      <div>
        <p style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 1, margin: 0 }}>{label}</p>
        <p style={{ fontSize: 14, fontWeight: 600, color: '#1e293b', margin: '3px 0 0' }}>{value}</p>
      </div>
    </div>
  );
}

// ─── Main Settings page ───────────────────────────────────────────────────────
const Settings: React.FC = () => {
  return (
    <div style={{
      minHeight: '100%', background: '#f8f9fb',
      fontFamily: "'Inter', system-ui, sans-serif",
      overflowY: 'auto',
    }}>
      {/* Page header */}
      <div style={{
        background: 'linear-gradient(135deg, #1a3557 0%, #234b7a 100%)',
        padding: '28px 40px',
        position: 'relative', overflow: 'hidden',
      }}>
        <div style={{ position: 'absolute', top: -30, right: -30, width: 160, height: 160, borderRadius: '50%', background: 'rgba(255,255,255,.05)' }} />
        <div style={{ position: 'absolute', bottom: -20, right: 140, width: 100, height: 100, borderRadius: '50%', background: 'rgba(255,255,255,.04)' }} />
        <div style={{ position: 'relative', zIndex: 1 }}>
          <p style={{ color: 'rgba(255,255,255,.65)', fontSize: 12, margin: '0 0 4px', textTransform: 'uppercase', letterSpacing: 1.2, fontWeight: 600 }}>Configuration</p>
          <h1 style={{ color: 'white', fontSize: 24, fontWeight: 800, margin: 0, letterSpacing: '-0.01em' }}>Paramètres</h1>
          <p style={{ color: 'rgba(255,255,255,.7)', fontSize: 13, margin: '6px 0 0', fontWeight: 400 }}>Gérez votre profil, vos préférences et vos intégrations.</p>
        </div>
      </div>

      <div style={{ maxWidth: 1100, margin: '0 auto', padding: '32px 40px', display: 'grid', gridTemplateColumns: '220px 1fr', gap: 32, alignItems: 'start' }}>

        {/* ── Sidebar nav ── */}
        <aside style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {/* Avatar card */}
          <div style={{
            background: 'white', borderRadius: 20, border: '1px solid #e2e8f0',
            padding: '24px 20px', display: 'flex', flexDirection: 'column', alignItems: 'center',
            gap: 12, marginBottom: 16, boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
          }}>
            <div style={{
              width: 64, height: 64, borderRadius: '50%',
              background: 'linear-gradient(135deg, #1a3557, #234b7a)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'white', fontSize: 22, fontWeight: 800, letterSpacing: 1,
              boxShadow: '0 4px 12px rgba(26,53,87,.3)',
            }}>
              SB
            </div>
            <div style={{ textAlign: 'center' }}>
              <p style={{ fontSize: 14, fontWeight: 700, color: '#1e293b', margin: 0 }}>{USER.name}</p>
              <p style={{ fontSize: 12, color: '#64748b', margin: '2px 0 0' }}>{USER.email}</p>
            </div>
            <span style={{
              background: '#1a355712', color: '#1a3557', borderRadius: 20,
              padding: '4px 14px', fontSize: 11, fontWeight: 700,
            }}>
              {USER.role}
            </span>
          </div>

          {/* Nav buttons */}
          {NAV.map((item) => (
            <button key={item.label} style={{
              display: 'flex', alignItems: 'center', gap: 10,
              padding: '10px 14px', borderRadius: 12, border: 'none',
              background: item.active ? '#1a3557' : 'transparent',
              color: item.active ? 'white' : '#64748b',
              fontSize: 13, fontWeight: 600, cursor: 'pointer',
              transition: 'all .15s', textAlign: 'left', fontFamily: 'inherit',
            }}
              onMouseEnter={e => { if (!item.active) (e.currentTarget as HTMLElement).style.background = '#f1f5f9'; }}
              onMouseLeave={e => { if (!item.active) (e.currentTarget as HTMLElement).style.background = 'transparent'; }}
            >
              <item.icon size={15} /> {item.label}
            </button>
          ))}

          <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid #e2e8f0' }}>
            <button style={{
              display: 'flex', alignItems: 'center', gap: 10,
              padding: '10px 14px', borderRadius: 12, border: 'none',
              background: 'transparent', color: '#ef4444',
              fontSize: 13, fontWeight: 600, cursor: 'pointer', width: '100%',
              transition: 'background .15s', fontFamily: 'inherit',
            }}
              onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = '#fef2f2'; }}
              onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = 'transparent'; }}
            >
              <LogOut size={15} /> Se déconnecter
            </button>
          </div>
        </aside>

        {/* ── Main content ── */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>

          {/* Stats row */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
            <StatCard label="Langue" value="Français 🇫🇷" color="#1a3557" />
            <StatCard label="Fuseau horaire" value="Casablanca (UTC+1)" color="#1a3557" />
            <StatCard label="Compte" value="Actif depuis 2026" color="#10b981" />
          </div>

          {/* Profil section */}
          <SectionCard title="Informations personnelles" icon={User}>
            <FieldRow label="Nom complet" value={USER.name} />
            <FieldRow label="Adresse e-mail" value={USER.email} />
            <FieldRow label="Poste" value={USER.role} />
            <FieldRow label="Fuseau horaire" value={USER.timezone} />
            <FieldRow label="Langue" value={USER.language} />
          </SectionCard>

          {/* Préférences IA */}
          <SectionCard title="Préférences IA" icon={Zap}>
            <FieldRow label="Modèle IA" value="Flex (Claude Sonnet 4.6)" />
            <FieldRow label="Style de réponse" value="Concis & Professionnel" />
            <FieldRow label="Résumé automatique" value="Activé" />
          </SectionCard>

          {/* Intégrations */}
          <SectionCard title="Intégrations Google" icon={Database}>
            <IntegrationRow icon={Mail}     label="Gmail"            connected color="#EA4335" />
            <IntegrationRow icon={FileText} label="Google Drive"     connected color="#4285F4" />
            <IntegrationRow icon={Calendar} label="Google Calendar"  connected color="#0F9D58" />
          </SectionCard>

          {/* Actions */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, paddingBottom: 32 }}>
            <button style={{
              padding: '11px 24px', borderRadius: 12, border: '1px solid #e2e8f0',
              background: 'white', color: '#64748b', fontSize: 13, fontWeight: 600,
              cursor: 'pointer', fontFamily: 'inherit', transition: 'background .15s',
            }}>
              Annuler
            </button>
            <button style={{
              padding: '11px 28px', borderRadius: 12, border: 'none',
              background: '#1a3557', color: 'white', fontSize: 13, fontWeight: 700,
              cursor: 'pointer', fontFamily: 'inherit', boxShadow: '0 4px 12px rgba(26,53,87,.25)',
              transition: 'background .15s',
            }}
              onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = '#234b7a'; }}
              onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = '#1a3557'; }}
            >
              Enregistrer les préférences
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Settings;
