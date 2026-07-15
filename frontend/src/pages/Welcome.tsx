import { useNavigate } from 'react-router-dom';
import { Mail, CalendarDays, CheckSquare, FolderOpen, ArrowRight } from 'lucide-react';

const FEATURES = [
  { icon: Mail,         label: 'Emails',      desc: 'Lisez, résumez et répondez à vos emails intelligemment.',         color: '#1a3557' },
  { icon: CalendarDays, label: 'Calendrier',  desc: 'Visualisez vos événements et planifiez votre agenda.',           color: '#234b7a' },
  { icon: CheckSquare,  label: 'Tâches',      desc: 'Suivez vos tâches et priorités en un coup d\'œil.',              color: '#1a3557' },
  { icon: FolderOpen,   label: 'Documents',   desc: 'Accédez et indexez vos fichiers Google Drive facilement.',        color: '#234b7a' },
];

export default function Welcome() {
  const navigate = useNavigate();

  return (
    <div style={{
      minHeight: '100vh',
      background: 'linear-gradient(160deg, #f8f9fb 0%, #eef2f8 50%, #f0f4fa 100%)',
      fontFamily: "'Inter', system-ui, sans-serif",
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '40px 24px',
      position: 'relative',
      overflow: 'hidden',
    }}>
      {/* Background shapes */}
      <div style={{
        position: 'absolute', top: -120, left: -120,
        width: 480, height: 480, borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(26,53,87,.06) 0%, transparent 70%)',
        pointerEvents: 'none',
      }} />
      <div style={{
        position: 'absolute', bottom: -80, right: -80,
        width: 360, height: 360, borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(35,75,122,.07) 0%, transparent 70%)',
        pointerEvents: 'none',
      }} />
      <div style={{
        position: 'absolute', top: '30%', right: '8%',
        width: 180, height: 180, borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(26,53,87,.04) 0%, transparent 70%)',
        pointerEvents: 'none',
      }} />

      {/* Main card */}
      <div style={{
        background: 'white',
        borderRadius: 32,
        border: '1px solid #e2e8f0',
        boxShadow: '0 20px 60px rgba(26,53,87,.10), 0 4px 16px rgba(0,0,0,.06)',
        padding: '56px 64px',
        maxWidth: 620,
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
        position: 'relative',
        zIndex: 1,
      }}>
        {/* Logo */}
        <div style={{
          width: 72, height: 72, borderRadius: 20,
          background: 'linear-gradient(135deg, #1a3557, #234b7a)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          boxShadow: '0 8px 24px rgba(26,53,87,.30)',
          marginBottom: 24,
        }}>
          <img src="/flex-logo.svg" alt="Flex" style={{ width: 40, height: 40, objectFit: 'contain' }} />
        </div>

        {/* Titre */}
        <h1 style={{
          fontSize: 34, fontWeight: 800, color: '#1a3557',
          margin: '0 0 14px', letterSpacing: '-0.02em', lineHeight: 1.15,
        }}>
          Bienvenue sur <span style={{ color: '#234b7a' }}>Flex</span>
        </h1>

        {/* Sous-titre */}
        <p style={{
          fontSize: 16, color: '#64748b', margin: '0 0 40px',
          lineHeight: 1.65, fontWeight: 400, maxWidth: 420,
        }}>
          Votre assistant intelligent pour gérer vos emails, documents, tâches et événements.
        </p>

        {/* CTA button */}
        <button
          onClick={() => navigate('/')}
          style={{
            display: 'flex', alignItems: 'center', gap: 10,
            background: 'linear-gradient(135deg, #1a3557, #234b7a)',
            color: 'white', border: 'none',
            padding: '15px 36px', borderRadius: 14,
            fontSize: 15, fontWeight: 700, cursor: 'pointer',
            boxShadow: '0 6px 20px rgba(26,53,87,.35)',
            transition: 'all .2s', fontFamily: 'inherit',
            letterSpacing: '0.01em',
          }}
          onMouseEnter={e => {
            (e.currentTarget as HTMLElement).style.transform = 'translateY(-2px)';
            (e.currentTarget as HTMLElement).style.boxShadow = '0 10px 28px rgba(26,53,87,.40)';
          }}
          onMouseLeave={e => {
            (e.currentTarget as HTMLElement).style.transform = 'translateY(0)';
            (e.currentTarget as HTMLElement).style.boxShadow = '0 6px 20px rgba(26,53,87,.35)';
          }}
        >
          Accéder à l'application <ArrowRight size={18} />
        </button>

        {/* Divider */}
        <div style={{
          width: '100%', height: 1, background: '#f1f5f9',
          margin: '40px 0 32px',
        }} />

        {/* Features grid */}
        <div style={{
          display: 'grid', gridTemplateColumns: '1fr 1fr',
          gap: 14, width: '100%',
        }}>
          {FEATURES.map(({ icon: Icon, label, desc, color }) => (
            <div key={label} style={{
              display: 'flex', alignItems: 'flex-start', gap: 12,
              padding: '14px 16px', borderRadius: 14,
              background: '#f8f9fb', border: '1px solid #e2e8f0',
              textAlign: 'left', transition: 'border-color .15s',
            }}
              onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = '#cbd5e1'; }}
              onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = '#e2e8f0'; }}
            >
              <div style={{
                width: 34, height: 34, borderRadius: 9, flexShrink: 0,
                background: color + '12', display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <Icon size={16} color={color} />
              </div>
              <div>
                <p style={{ fontSize: 13, fontWeight: 700, color: '#1e293b', margin: '0 0 2px' }}>{label}</p>
                <p style={{ fontSize: 11.5, color: '#64748b', margin: 0, lineHeight: 1.5 }}>{desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Footer */}
      <p style={{
        marginTop: 28, fontSize: 12, color: '#94a3b8',
        position: 'relative', zIndex: 1,
      }}>
        Flex — Assistant intelligent · Souhaila Belaidi
      </p>
    </div>
  );
}
