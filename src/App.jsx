import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Trophy, PlusCircle, ShieldAlert, Users, Camera, 
  CheckCircle2, Sparkles, LogOut, Plus, UserPlus, Key, User, 
  Beer, Copy, Check, ChevronRight, ArrowLeft, BookOpen, Flag, 
  XCircle, Share2, RefreshCw, Eye, Sun, Crown, Trash2, Clock, Lock, Award,
  Newspaper, Store, Pencil 
} from 'lucide-react';
import Chiosco, { GodPinModal, GodBollettinoConsole, OwnedItemsShowcase } from './Chiosco';
const isUserInBeerGroup = (beerItem, userId) => {
  if (!beerItem || !userId) return false;
  if (beerItem.playerId === userId) return true;
  if (Array.isArray(beerItem.taggedIds) && beerItem.taggedIds.includes(userId)) return true;
  if (Array.isArray(beerItem.participants) && beerItem.participants.some(p => p.id === userId)) return true;
  return false;
};
const isCaptainBeerForUser = (beerItem, userId) => {
  if (!beerItem || !userId) return false;
  if (Array.isArray(beerItem.participants) && beerItem.participants.length > 0) {
    return beerItem.participants.some(p => p && p.id === userId && p.isCaptainBeer);
  }
  return beerItem.playerId === userId && Boolean(beerItem.isCaptainBeer);
};
// ============================================================================
// 🔗 LINK FIREBASE REALTIME DATABASE PRECONFIGURATO
// ============================================================================
const CLOUD_DB_URL = "https://sempre-noi-default-rtdb.europe-west1.firebasedatabase.app/"; 

const cleanDbUrl = CLOUD_DB_URL ? CLOUD_DB_URL.replace(/\/$/, "") : "";

// ============================================================================
// 🛡️ SCUDO ANTI-SCHERMO SCURO E ARCHIVIO CLOUD SEPARATO PER L'ALBUM FOTO
// ============================================================================
const APP_CACHE_VERSION = 'sn_v4_cloud_album';
try {
  if (localStorage.getItem('sempre_noi_cache_version') !== APP_CACHE_VERSION) {
    // Rimuove solo la copia locale pesante delle leghe (le leghe vere si riscaricano da Firebase in 1 secondo)
    localStorage.removeItem('sempre_noi_leagues_v3');
    localStorage.setItem('sempre_noi_cache_version', APP_CACHE_VERSION);
  }
} catch (e) {}

const safeGetStorage = (key, fallbackValue) => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallbackValue;
    const parsed = JSON.parse(raw);
    return parsed !== null && parsed !== undefined ? parsed : fallbackValue;
  } catch (e) {
    try { localStorage.removeItem(key); } catch (_) {}
    return fallbackValue;
  }
};

const safeSetStorage = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {}
};

// Salva le leghe nel telefono SENZA le foto base64 dell'Album (così non supera mai i 5MB e non fa schermo scuro!)
const safeSetStorageLeagues = (leaguesList) => {
  try {
    const lightLeagues = (leaguesList || []).map(l => ({
      ...l,
      feed: (l.feed || []).filter(item => item && !item.inVarCloud),
      history: (l.history || []).map(h => (h && h.photoUrl ? { ...h, hasPhoto: true, photoUrl: null } : h))
    }));
    localStorage.setItem('sempre_noi_leagues_v3', JSON.stringify(lightLeagues));
  } catch (e) {
    try { localStorage.removeItem('sempre_noi_leagues_v3'); } catch (_) {}
  }
};

// Mantiene la foto in Full HD Nitida (1080px • Qualità 88%) quando passa dalla Sala VAR all'Album Cloud
const compressToPolaroid = (dataUrl) => {
  return new Promise((resolve) => {
    if (!dataUrl || !String(dataUrl).startsWith('data:image')) return resolve(dataUrl);
    const img = new Image();
    img.onload = () => {
      try {
        const maxW = 1080;
        const scale = Math.min(1, maxW / (img.width || maxW));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round((img.width || maxW) * scale);
        canvas.height = Math.round((img.height || maxW) * scale);
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.88));
      } catch (err) {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
};
// Salva la foto nel Cloud in una cartella separata (/albums) così la classifica resta leggerissima
const savePhotoToCloudAlbum = async (leagueId, memoryId, rawPhotoUrl) => {
  if (!cleanDbUrl || !leagueId || !memoryId || !rawPhotoUrl) return rawPhotoUrl;
  try {
    const polaroidUrl = await compressToPolaroid(rawPhotoUrl);
    await fetch(`${cleanDbUrl}/albums/${leagueId}/${memoryId}.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: memoryId, photoUrl: polaroidUrl, savedAtMs: Date.now() })
    });
    return polaroidUrl;
  } catch (e) {
    return rawPhotoUrl;
  }
};

const deletePhotoFromCloudAlbum = async (leagueId, memoryId) => {
  if (!cleanDbUrl || !leagueId || !memoryId) return;
  try {
    await fetch(`${cleanDbUrl}/albums/${leagueId}/${memoryId}.json`, { method: 'DELETE' });
  } catch (e) {}
};

// Durata massima delle notizie: 24 ore
const GAZZETTA_EXPIRY_MS = 24 * 60 * 60 * 1000;

// Filtra solo le notizie uscite nelle ultime 24 ore (massimo 30)
const filterActiveGazzettaNews = (newsList, nowMs = Date.now()) => {
  return (newsList || [])
    .filter(n => n && n.createdAtMs && (nowMs - Number(n.createdAtMs)) < GAZZETTA_EXPIRY_MS)
    .slice(0, 30);
};

// --- TEMA NATALIZIO AUTOMATICO (1 DICEMBRE -> 6 GENNAIO) ---
const isChristmasSeason = () => {
  const now = new Date();
  const m = now.getMonth(); // 11 = Dicembre, 0 = Gennaio
  const d = now.getDate();
  return m === 11 || (m === 0 && d <= 6);
};

function SantaHatOverlay({ className = '' }) {
  return (
    <svg
      viewBox="0 0 48 48"
      className={`pointer-events-none absolute z-30 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)] ${className}`}
    >
      {/* Corpo rosso del cappello piegato a sinistra */}
      <path
        d="M11 31 C13 17, 24 8, 35 12 C30 14, 24 18, 17 26 L10 25 C7 22, 11 10, 23 8 C33 6, 40 16, 40 31 Z"
        fill="#dc2626"
        stroke="#7f1d1d"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {/* Riflesso rosso acceso */}
      <path
        d="M18 14 C24 10, 31 11, 35 19"
        stroke="#fca5a5"
        strokeWidth="2.2"
        strokeLinecap="round"
        fill="none"
        opacity="0.55"
      />
      {/* Pompon bianco morbido sulla punta */}
      <circle cx="9.5" cy="24" r="5" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.2" />
      <circle cx="8" cy="22.5" r="1.6" fill="#ffffff" />
      {/* Bordo bianco in pelliccia */}
      <rect x="8" y="29" width="34" height="8.5" rx="4.2" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.3" />
      <path d="M12 32.5 H38" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function ChristmasLightsGarland() {
  const bulbs = [
    { x: 18, y: 12, color: '#fbbf24', glow: 'rgba(251,191,36,0.85)', cls: 'sn-xmas-a' },
    { x: 52, y: 15, color: '#ef4444', glow: 'rgba(239,68,68,0.85)', cls: 'sn-xmas-b' },
    { x: 86, y: 11, color: '#10b981', glow: 'rgba(16,185,129,0.85)', cls: 'sn-xmas-a' },
    { x: 120, y: 15, color: '#38bdf8', glow: 'rgba(56,189,248,0.85)', cls: 'sn-xmas-b' },
    { x: 155, y: 12, color: '#fbbf24', glow: 'rgba(251,191,36,0.85)', cls: 'sn-xmas-a' },
    { x: 190, y: 15, color: '#ef4444', glow: 'rgba(239,68,68,0.85)', cls: 'sn-xmas-b' },
    { x: 225, y: 12, color: '#10b981', glow: 'rgba(16,185,129,0.85)', cls: 'sn-xmas-a' },
    { x: 260, y: 15, color: '#fbbf24', glow: 'rgba(251,191,36,0.85)', cls: 'sn-xmas-b' },
    { x: 294, y: 11, color: '#38bdf8', glow: 'rgba(56,189,248,0.85)', cls: 'sn-xmas-a' },
    { x: 328, y: 15, color: '#ef4444', glow: 'rgba(239,68,68,0.85)', cls: 'sn-xmas-b' },
    { x: 362, y: 12, color: '#10b981', glow: 'rgba(16,185,129,0.85)', cls: 'sn-xmas-a' }
  ];

  return (
    <div className="pointer-events-none absolute left-0 right-0 -bottom-4 !mt-0 z-30 overflow-visible">
      <style>{`
        @keyframes snXmasPulse {
          0%, 100% { opacity: 0.45; }
          50% { opacity: 1; }
        }
        .sn-xmas-a { animation: snXmasPulse 1.8s infinite ease-in-out; }
        .sn-xmas-b { animation: snXmasPulse 1.8s infinite ease-in-out 0.9s; }
      `}</style>
      <svg viewBox="0 0 380 24" className="w-full h-5 overflow-visible">
        {/* Filo festone scuro ondulato */}
        <path
          d="M0 3 Q35 12 70 4 Q105 13 140 4 Q175 13 210 4 Q245 13 280 4 Q315 13 350 4 Q366 9 380 3"
          fill="none"
          stroke="#1e293b"
          strokeWidth="2.2"
        />
        <path
          d="M0 3 Q35 12 70 4 Q105 13 140 4 Q175 13 210 4 Q245 13 280 4 Q315 13 350 4 Q366 9 380 3"
          fill="none"
          stroke="#065f46"
          strokeWidth="1"
          opacity="0.85"
        />
        {bulbs.map((b, idx) => (
          <g key={idx}>
            <rect x={b.x - 2} y={b.y - 5} width="4" height="3.5" rx="0.8" fill="#334155" />
            <circle cx={b.x} cy={b.y + 2} r="6.5" fill={b.glow} opacity="0.35" className={b.cls} />
            <ellipse cx={b.x} cy={b.y + 2} rx="3.1" ry="4.4" fill={b.color} className={b.cls} />
            <circle cx={b.x - 1} cy={b.y + 0.5} r="1" fill="#ffffff" opacity="0.85" />
          </g>
        ))}
      </svg>
    </div>
  );
}

function PodiumSnowCap() {
  return (
    <svg
      viewBox="0 0 120 20"
      preserveAspectRatio="none"
      className="pointer-events-none absolute -top-1.5 left-0 right-0 w-full h-4 z-10 drop-shadow-[0_2px_3px_rgba(15,23,42,0.5)]"
    >
      <path
        d="M1 8 C6 1, 20 1, 32 4 C44 1, 62 0, 78 4 C92 1, 110 1, 119 8 L119 12 C112 16, 105 11, 98 14 C90 18, 82 11, 72 13 C62 15, 55 19, 45 13 C36 10, 29 17, 20 13 C12 10, 6 15, 1 11 Z"
        fill="#f8fafc"
      />
      <path
        d="M3 10 C10 14, 15 9, 22 12 C30 15, 37 9, 46 12 C56 17, 63 13, 73 12 C83 10, 91 16, 99 13 C106 10, 112 14, 117 11"
        fill="none"
        stroke="#bae6fd"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.8"
      />
    </svg>
  );
}
function NavSnowBorder() {
  return (
    <svg
      viewBox="0 0 400 18"
      preserveAspectRatio="none"
      className="pointer-events-none absolute -top-2.5 left-0 right-0 w-full h-3.5 z-10 drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]"
    >
      <path
        d="M0 9 C18 2, 34 3, 52 7 C70 2, 92 1, 114 6 C134 2, 158 2, 178 7 C198 1, 224 1, 246 6 C268 2, 290 2, 312 7 C334 2, 358 1, 378 6 C388 3, 395 5, 400 8 L400 12 C388 15, 376 10, 362 13 C346 17, 332 10, 316 14 C300 17, 286 11, 270 14 C252 17, 238 10, 222 13 C206 17, 190 10, 174 14 C156 17, 142 10, 126 13 C108 17, 94 10, 78 14 C60 17, 46 10, 30 13 C16 16, 8 12, 0 11 Z"
        fill="#f8fafc"
      />
      <path
        d="M2 11 C12 14, 22 11, 32 13 C48 16, 62 10, 78 13 C96 16, 110 10, 128 13 C144 16, 158 10, 176 13 C192 16, 208 10, 224 13 C240 16, 254 10, 272 13 C288 16, 302 10, 318 13 C334 16, 348 10, 364 13 C378 15, 388 11, 398 11"
        fill="none"
        stroke="#bae6fd"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.85"
      />
    </svg>
  );
}

function StappaWreathIcon({ active = false }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={`w-6 h-6 -my-0.5 transition-transform ${
        active ? 'scale-110 drop-shadow-[0_0_6px_rgba(251,191,36,0.75)]' : 'opacity-90'
      }`}
    >
      {/* Corona di foglie di pungitopo */}
      <circle cx="16" cy="15.5" r="10.5" fill="none" stroke="#15803d" strokeWidth="4.2" strokeDasharray="5 1.6" />
      <circle cx="16" cy="15.5" r="10.5" fill="none" stroke="#22c55e" strokeWidth="2.2" strokeDasharray="3.2 3.4" strokeDashoffset="1.5" />
      {/* Bacche rosse del pungitopo */}
      <circle cx="16" cy="4.8" r="1.7" fill="#ef4444" />
      <circle cx="7.2" cy="10.2" r="1.5" fill="#ef4444" />
      <circle cx="24.8" cy="10.2" r="1.5" fill="#ef4444" />
      <circle cx="7.6" cy="20.8" r="1.5" fill="#ef4444" />
      <circle cx="24.4" cy="20.8" r="1.5" fill="#ef4444" />
      {/* Fiocco rosso natalizio in basso */}
      <path d="M16 25.5 L11.5 23 L12.2 27.6 Z M16 25.5 L20.5 23 L19.8 27.6 Z" fill="#dc2626" stroke="#7f1d1d" strokeWidth="0.6" strokeLinejoin="round" />
      <path d="M15.2 26.2 L13.2 30.2 M16.8 26.2 L18.8 30.2" stroke="#dc2626" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="16" cy="25.5" r="1.5" fill="#f87171" />
      {/* Simbolo "+" al centro */}
      <path
        d="M16 11.2 V19.8 M11.7 15.5 H20.3"
        stroke={active ? '#fbbf24' : '#f8fafc'}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}function ClassificaTreeIcon({ active = false }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={`w-6 h-6 -my-0.5 transition-transform ${
        active ? 'scale-110 drop-shadow-[0_0_6px_rgba(251,191,36,0.75)]' : 'opacity-90'
      }`}
    >
      {/* Tronco */}
      <rect x="13.5" y="25" width="5" height="5" rx="1" fill="#92400e" stroke="#451a03" strokeWidth="0.8" />
      {/* Chioma a 3 livelli */}
      <polygon points="16,14 6.5,25.5 25.5,25.5" fill="#15803d" stroke="#14532d" strokeWidth="1" strokeLinejoin="round" />
      <polygon points="16,10 8.5,19.5 23.5,19.5" fill="#16a34a" stroke="#14532d" strokeWidth="1" strokeLinejoin="round" />
      <polygon points="16,6.5 11,14 21,14" fill="#22c55e" stroke="#15803d" strokeWidth="0.9" strokeLinejoin="round" />
      {/* Palline colorate */}
      <circle cx="13.5" cy="17.5" r="1.4" fill="#ef4444" />
      <circle cx="18.8" cy="18.2" r="1.3" fill="#fde047" />
      <circle cx="11.8" cy="23" r="1.4" fill="#38bdf8" />
      <circle cx="19.8" cy="22.8" r="1.4" fill="#ef4444" />
      <circle cx="16" cy="22" r="1.2" fill="#fde047" />
      {/* Stellina d'oro in cima */}
      <polygon
        points="16,1.5 17.3,4.4 20.5,4.7 18,6.7 18.8,9.8 16,8.1 13.2,9.8 14,6.7 11.5,4.7 14.7,4.4"
        fill={active ? '#fde047' : '#fbbf24'}
        stroke="#b45309"
        strokeWidth="0.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function VarBaubleIcon({ active = false }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={`w-6 h-6 -my-0.5 transition-transform ${
        active ? 'scale-110 drop-shadow-[0_0_6px_rgba(239,68,68,0.85)]' : 'opacity-90'
      }`}
    >
      {/* Gancetto e cappuccio dorato */}
      <circle cx="16" cy="4.2" r="2" fill="none" stroke="#fde047" strokeWidth="1.5" />
      <rect x="13" y="5.8" width="6" height="3.2" rx="1" fill="#fbbf24" stroke="#92400e" strokeWidth="0.8" />
      {/* Palla di Natale rossa */}
      <circle cx="16" cy="19" r="10.4" fill="#dc2626" stroke={active ? '#fde047' : '#7f1d1d'} strokeWidth="1.3" />
      {/* Riflesso lucido */}
      <path d="M9.8 14.5 C10.8 11.8, 13 10.5, 15.2 10.4" stroke="#fca5a5" strokeWidth="1.8" strokeLinecap="round" fill="none" opacity="0.7" />
      {/* Punto esclamativo bianco centrale */}
      <path d="M16 13.2 V20.4" stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round" />
      <circle cx="16" cy="24.2" r="1.55" fill="#ffffff" />
    </svg>
  );
}

function AlboBellIcon({ active = false }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={`w-6 h-6 -my-0.5 transition-transform ${
        active ? 'scale-110 drop-shadow-[0_0_6px_rgba(251,191,36,0.85)]' : 'opacity-90'
      }`}
    >
      {/* Batacchio in basso */}
      <circle cx="16" cy="26.2" r="2.6" fill="#d97706" stroke="#78350f" strokeWidth="0.9" />
      {/* Campana dorata */}
      <path
        d="M16 7.5 C11.5 7.5, 9.5 11.8, 9 18 L6.8 24 H25.2 L23 18 C22.5 11.8, 20.5 7.5, 16 7.5 Z"
        fill={active ? '#fde047' : '#fbbf24'}
        stroke="#92400e"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      {/* Riflesso lucido sulla campana */}
      <path d="M12.2 12.2 C11.3 15, 11 18, 10.4 20.8" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" fill="none" opacity="0.75" />
      {/* Fascia sul bordo */}
      <line x1="8" y1="22" x2="24" y2="22" stroke="#b45309" strokeWidth="1.1" />
      {/* Fiocchetto rosso in cima */}
      <path d="M16 7.5 L11 4.5 L11.8 9.2 Z M16 7.5 L21 4.5 L20.2 9.2 Z" fill="#dc2626" stroke="#7f1d1d" strokeWidth="0.7" strokeLinejoin="round" />
      <circle cx="16" cy="7.5" r="1.7" fill="#ef4444" stroke="#7f1d1d" strokeWidth="0.6" />
    </svg>
  );
}

function ChioscoMarketIcon({ active = false }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={`w-6 h-6 -my-0.5 transition-transform ${
        active ? 'scale-110 drop-shadow-[0_0_6px_rgba(251,191,36,0.75)]' : 'opacity-90'
      }`}
    >
      {/* Struttura in legno del banchetto */}
      <rect x="6" y="14" width="20" height="14.5" rx="1.5" fill="#78350f" stroke="#451a03" strokeWidth="1" />
      {/* Vetrina illuminata calda */}
      <rect x="8.5" y="15.5" width="15" height="6.5" rx="1" fill={active ? '#fef08a' : '#fbbf24'} />
      {/* Bancone frontale */}
      <rect x="5" y="21.5" width="22" height="3" rx="1" fill="#b45309" stroke="#451a03" strokeWidth="0.8" />
      {/* Tettuccio a righe rosso e bianco */}
      <path d="M4.5 14 L7 8.5 H25 L27.5 14 Z" fill="#f8fafc" stroke="#7f1d1d" strokeWidth="0.9" strokeLinejoin="round" />
      <polygon points="7,8.5 11.2,8.5 9.8,14 4.8,14" fill="#dc2626" />
      <polygon points="14.2,8.5 17.8,8.5 18,14 14,14" fill="#dc2626" />
      <polygon points="20.8,8.5 25,8.5 27.2,14 22.2,14" fill="#dc2626" />
      {/* Filo di neve sul tetto */}
      <path
        d="M6.2 8.5 C9.5 6.2, 13 6.5, 16 7.4 C19 6.2, 22.5 6.3, 25.8 8.5 C23.5 9.6, 20.5 8.4, 18 9.2 C15.2 9.8, 12.8 8.4, 10 9.2 C8.2 9.5, 7 9.1, 6.2 8.5 Z"
        fill="#ffffff"
        stroke="#bae6fd"
        strokeWidth="0.6"
      />
    </svg>
  );
}

// --- LOGO UFFICIALE NON DEFORMATO ---
function SempreNoiLogo({ size = "md" }) {
  const [imgError, setImgError] = useState(false);
  const showXmas = isChristmasSeason();
  const sizeClasses = {
    sm: "w-10 h-10",
    md: "w-12 h-12",
    lg: "w-20 h-20"
  }[size] || "w-12 h-12";

  return (
    <div className={`${sizeClasses} relative aspect-square shrink-0`}>
      <div className="w-full h-full rounded-full overflow-hidden border-2 border-amber-400 bg-slate-900 flex items-center justify-center shadow-lg shadow-amber-500/20">
        {!imgError ? (
          <img
            src="/logo.jpg"
            alt="Sempre Noi Logo"
            className="w-full h-full object-cover aspect-square"
            onError={() => setImgError(true)}
          />
        ) : (
          <svg viewBox="0 0 64 64" className="w-full h-full p-1.5" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M32 6V12M24 9L27 14M40 9L37 14" stroke="#FBBF24" strokeWidth="2.5" strokeLinecap="round"/>
            <g transform="rotate(-10 22 32)">
              <rect x="13" y="20" width="15" height="22" rx="3" fill="#F59E0B" stroke="#FEF3C7" strokeWidth="2"/>
              <path d="M13 24H9C7.5 24 7 25.5 7 27.5V34.5C7 36.5 7.5 38 9 38H13" stroke="#FEF3C7" strokeWidth="2.5"/>
              <path d="M12 20C12 16 15.5 14 20.5 14C25.5 14 29 16 29 20H12Z" fill="#FFFBEB"/>
            </g>
            <g transform="rotate(10 42 32)">
              <rect x="36" y="20" width="15" height="22" rx="3" fill="#F59E0B" stroke="#FEF3C7" strokeWidth="2"/>
              <path d="M51 24H55C56.5 24 57 25.5 57 27.5V34.5C57 36.5 56.5 38 55 38H51" stroke="#FEF3C7" strokeWidth="2.5"/>
              <path d="M35 20C35 16 38.5 14 43.5 14C48.5 14 52 16 52 20H35Z" fill="#FFFBEB"/>
            </g>
          </svg>
        )}
      </div>
      {showXmas && <SantaHatOverlay className="-top-[26%] -left-[18%] w-[68%] h-[68%] -rotate-12" />}
    </div>
  );
}

// --- CATALOGO BICCHIERI AVATAR (8 STILI + LATTINA AMMACCATA PENITENZA 24H) ---
const BEER_GLASS_TYPES = [
  { id: 'weiss', name: 'Weiss / Weizen', shortName: 'Weiss', shortDesc: 'Vaso slanciato dorato' },
  { id: 'lager', name: 'Lager Classica', shortName: 'Lager', shortDesc: 'Boccale classico da pub' },
  { id: 'pilsner', name: 'Pilsner / Kölsch', shortName: 'Pilsner', shortDesc: 'Cilindro Stange slanciato' },
  { id: 'keller', name: 'Keller / Oktoberfest', shortName: 'Oktober', shortDesc: 'Maßkrug 1L con fossette' },
  { id: 'ipa', name: 'IPA Artigianale', shortName: 'IPA', shortDesc: 'Calice Teku con base' },
  { id: 'session_ipa', name: 'Session IPA', shortName: 'Session IPA', shortDesc: 'Pinta Nonic chiara' },
  { id: 'dipa', name: 'DIPA (Double IPA)', shortName: 'DIPA', shortDesc: 'Snifter tulipano ramato' },
  { id: 'bock', name: 'Rossa / Doppio Malto', shortName: 'Bock', shortDesc: 'Calice Thistle rosso rubino' },
  { id: 'triple', name: 'Tripel Belga', shortName: 'Tripel', shortDesc: 'Calice a coppa dorato' },
  { id: 'trappista', name: 'Trappista', shortName: 'Trappista', shortDesc: 'Coppa larga bruno-ambrata' },
  { id: 'stout', name: 'Stout Irlandese', shortName: 'Stout', shortDesc: 'Pinta scura cremosa' },
  { id: 'boccione', name: 'Boccione 66cl', shortName: 'Boccione 66', shortDesc: 'Bottiglia ignorante da 66cl' }
];

const isCrushedCanActive = (member) => {
  return Boolean(member?.rumenoUntil && Number(member.rumenoUntil) > Date.now());
};

// Calcola la serie attiva della serata (si azzera 3 ore dopo l'ultima birra stappata)
const STREAK_EXPIRY_MS = 3 * 60 * 60 * 1000;
const BENCH_THRESHOLD_MS = 5 * 24 * 60 * 60 * 1000; // 5 giorni di astinenza = Panchinaro

const getActiveSessionStreak = (member, nowMs = Date.now()) => {
  if (!member?.lastDrinkAtMs || !member?.dailyCount) return 0;
  if ((nowMs - Number(member.lastDrinkAtMs)) > STREAK_EXPIRY_MS) return 0;
  return Number(member.dailyCount || 0);
};

const getBenchDays = (member, nowMs = Date.now()) => {
  if (!member) return 0;
  if (!member.lastDrinkAtMs) return (member.beers || 0) === 0 ? 5 : 0;
  const diff = nowMs - Number(member.lastDrinkAtMs);
  if (diff < BENCH_THRESHOLD_MS) return 0;
  return Math.max(5, Math.floor(diff / (24 * 60 * 60 * 1000)));
};
const getAstinenceFillRatio = (member, nowMs = Date.now()) => {
  if (!member) return 1.0;
  if (!member.lastDrinkAtMs) return (member.beers || 0) === 0 ? 0.0 : 1.0;
  const diff = nowMs - Number(member.lastDrinkAtMs);
  const days = diff / (24 * 60 * 60 * 1000);
  if (days < 1) return 1.0; // Prime 24 ore: pieno al 100% con schiuma
  if (days >= 5) return 0.0; // Dal 5° giorno: vuoto totale + ragnatela (Panchinaro)
  return Math.max(0.15, 1.0 - (days / 5)); // Giorni 1→4: cala progressivamente
};
const getMemberStreakLevel = (member, nowMs = Date.now()) => {
  const count = getActiveSessionStreak(member, nowMs);
  if (count >= 5) return 'comet';
  if (count >= 3) return 'fire';
  if (getBenchDays(member, nowMs) >= 5) return 'bench';
  return 'none';
};

const formatCaptainTimeLeft = (expiresAtMs, nowMs) => {
  if (!expiresAtMs) return '4h 00m';
  const diff = Number(expiresAtMs) - nowMs;
  if (diff <= 0) return '4h scadute (Attesa VAR)';
  const hrs = Math.floor(diff / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  return `${hrs}h ${String(mins).padStart(2, '0')}m`;
};

function BeerGlassAvatar({ type = 'weiss', size = 'md', isRumeno = false, crushed = false, streakLevel = 'none', streakCount = 0, streak = 0, dailyCount = 0, lastDrinkAtMs = undefined, beers = 1 }) {
  const sizeClasses = {
    xs: 'w-8 h-8',
    sm: 'w-10 h-10',
    md: 'w-12 h-12',
    lg: 'w-14 h-14',
    xl: 'w-16 h-16'
  };
  const validTypes = ['weiss', 'lager', 'pilsner', 'keller', 'ipa', 'session_ipa', 'dipa', 'bock', 'triple', 'trappista', 'stout', 'boccione'];
  const effectiveType = validTypes.includes(type) ? type : 'weiss';

  const showRumenoCan = Boolean(isRumeno || crushed);
  const activeStreak = Math.max(Number(streakCount || 0), Number(streak || 0), Number(dailyCount || 0));
  const isComet = streakLevel === 'comet' || activeStreak >= 5;
  const isOnFire = !isComet && (streakLevel === 'fire' || (activeStreak >= 3 && activeStreak < 5));

  const fillRatio = lastDrinkAtMs !== undefined
    ? getAstinenceFillRatio({ lastDrinkAtMs, beers })
    : (streakLevel === 'bench' ? 0 : 1);

  const isBench = !isComet && !isOnFire && (streakLevel === 'bench' || fillRatio <= 0);
  const liquidClipPct = Math.round((1 - fillRatio) * 100); // 0% = pieno, 85% = quasi vuoto

  return (
    <div
      style={{ '--sn-clip-y': `${liquidClipPct}%` }}
      className={`${sizeClasses[size] || sizeClasses.md} ${isBench ? 'sn-empty-glass' : fillRatio < 1 ? 'sn-draining-glass' : ''} relative isolate rounded-2xl flex items-center justify-center p-1 select-none shrink-0 transition-all duration-300 ${
        isComet
          ? 'bg-gradient-to-b from-sky-950 via-indigo-950 to-slate-950 border-2 border-cyan-300 shadow-[0_0_22px_rgba(56,189,248,0.95)] scale-105'
          : isOnFire
          ? 'bg-gradient-to-b from-red-950 via-orange-950/90 to-slate-950 border-2 border-amber-400 shadow-[0_0_18px_rgba(249,115,22,0.9)] scale-105'
          : showRumenoCan
          ? 'bg-red-950/80 border-2 border-red-500 shadow-[0_0_12px_rgba(239,68,68,0.5)]'
          : isBench
          ? 'bg-gradient-to-b from-slate-900 via-slate-950 to-black border-2 border-slate-600/80 shadow-inner opacity-85'
          : 'bg-gradient-to-b from-slate-800/90 to-slate-950 border border-amber-400/50 shadow-inner'
      }`}
    >
      {/* 🕸️ EFFETTO PANCHINARO: SVUOTA IL BICCHIERE + RAGNATELA E RAGNETTO DENTRO IL VETRO */}
      {isBench && (
        <>
          <style>{`
            .sn-empty-glass [fill="url(#foam3DGrad)"],
            .sn-empty-glass [fill="url(#warmFoamGrad)"],
            .sn-empty-glass circle:not([stroke]),
            .sn-empty-glass ellipse[fill="#ef4444"],
            .sn-empty-glass ellipse[fill="#d97706"],
            .sn-empty-glass path[fill="#78350f"],
            .sn-empty-glass rect[fill="#facc15"] {
              opacity: 0 !important;
            }
            .sn-empty-glass [fill="url(#goldWeissGrad)"],
            .sn-empty-glass [fill="url(#lagerGoldGrad)"],
            .sn-empty-glass [fill="url(#pilsStrawGrad)"],
            .sn-empty-glass [fill="url(#amberIpaGrad)"],
            .sn-empty-glass [fill="url(#copperDipaGrad)"],
            .sn-empty-glass [fill="url(#rubyBockGrad)"],
            .sn-empty-glass [fill="url(#trappistGrad)"],
            .sn-empty-glass [fill="url(#stoutBlackGrad)"] {
              fill: rgba(148, 163, 184, 0.08) !important;
            }
            .sn-empty-glass line[stroke="#fef9c3"],
            .sn-empty-glass line[stroke="#ca8a04"],
            .sn-empty-glass rect[stroke="#fef9c3"] {
              stroke: rgba(148, 163, 184, 0.25) !important;
              fill: transparent !important;
            }
          `}</style>
          <svg
            viewBox="0 0 64 64"
            className="pointer-events-none absolute -inset-1.5 w-[calc(100%+12px)] h-[calc(100%+12px)] z-20 overflow-visible"
          >
            {/* Ragnatela sull'angolo alto-destro del bicchiere vuoto */}
            <g stroke="#cbd5e1" strokeWidth="0.9" fill="none" opacity="0.85">
              <path d="M36 10 L58 6 M36 10 L60 18 M36 10 L55 30 M36 10 L43 32" />
              <path d="M43 9 Q47 13 44 17 Q41 21 38 19" />
              <path d="M50 7 Q54 14 50 22 Q46 26 40 25" />
              <path d="M56 6 Q60 16 54 28 Q48 31 42 30" />
            </g>
            {/* Filo di ragnatela + Ragnetto appeso dentro il bicchiere vuoto */}
            <line x1="31" y1="15" x2="31" y2="30" stroke="#94a3b8" strokeWidth="0.8" strokeDasharray="1.5 1" />
            <circle cx="31" cy="31.5" r="2.2" fill="#0f172a" stroke="#cbd5e1" strokeWidth="0.8" />
            <path d="M27.5 30 L34.5 33 M27.5 33 L34.5 30 M27 31.5 H35" stroke="#cbd5e1" strokeWidth="0.7" strokeLinecap="round" />
          </svg>
        </>
      )}
      {/* 📉 LIVELLO GRADUALE LIQUIDO NEI 4 GIORNI DI ASTINENZA */}
      {!isBench && fillRatio < 1 && (
        <style>{`
          .sn-draining-glass [fill="url(#foam3DGrad)"],
          .sn-draining-glass [fill="url(#warmFoamGrad)"] {
            opacity: 0 !important;
          }
          .sn-draining-glass [fill="url(#goldWeissGrad)"],
          .sn-draining-glass [fill="url(#lagerGoldGrad)"],
          .sn-draining-glass [fill="url(#pilsStrawGrad)"],
          .sn-draining-glass [fill="url(#amberIpaGrad)"],
          .sn-draining-glass [fill="url(#copperDipaGrad)"],
          .sn-draining-glass [fill="url(#rubyBockGrad)"],
          .sn-draining-glass [fill="url(#trappistGrad)"],
          .sn-draining-glass [fill="url(#stoutBlackGrad)"] {
            clip-path: inset(var(--sn-clip-y) 0 0 0);
            transition: clip-path 0.5s ease;
          }
        `}</style>
      )}
      {/* 🔥 EFFETTO PRO: CORONA DI FIAMME SUL CONTORNO (IL CENTRO RESTA 100% LIBERO!) */}
      {isOnFire && (
        <svg
          viewBox="0 0 64 64"
          className="pointer-events-none absolute -inset-3 w-[calc(100%+24px)] h-[calc(100%+24px)] z-20 overflow-visible drop-shadow-[0_0_7px_rgba(249,115,22,0.95)]"
        >
          <defs>
            <linearGradient id="proFireRingOuter" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor="#dc2626" />
              <stop offset="50%" stopColor="#f97316" />
              <stop offset="100%" stopColor="#fde047" />
            </linearGradient>
            <linearGradient id="proFireRingInner" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor="#f97316" />
              <stop offset="65%" stopColor="#facc15" />
              <stop offset="100%" stopColor="#ffffff" />
            </linearGradient>
          </defs>

          {/* Fiamma Laterale Sinistra (abbraccia il bordo sinistro senza entrare al centro) */}
          <path
            d="M11 52 C3 44, 1 32, 6 22 C3 26, 2 16, 9 9 C7 16, 10 20, 12 14 C10 24, 10 38, 12 49 Z"
            fill="url(#proFireRingOuter)"
            className="animate-pulse"
          />
          <path
            d="M11.5 47 C6 40, 5 30, 8.5 21 C7 26, 9 29, 11.5 24 C10.5 32, 10.5 40, 11.5 47 Z"
            fill="url(#proFireRingInner)"
          />

          {/* Fiamma Laterale Destra (abbraccia il bordo destro senza entrare al centro) */}
          <path
            d="M53 52 C61 44, 63 32, 58 22 C61 26, 62 16, 55 9 C57 16, 54 20, 52 14 C54 24, 54 38, 52 49 Z"
            fill="url(#proFireRingOuter)"
            className="animate-pulse"
          />
          <path
            d="M52.5 47 C58 40, 59 30, 55.5 21 C57 26, 55 29, 52.5 24 C53.5 32, 53.5 40, 52.5 47 Z"
            fill="url(#proFireRingInner)"
          />

          {/* Corona di Fuoco Superiore (spunta sopra il bordo alto dell'avatar) */}
          <path
            d="M11 13 C14 5, 19 3, 22 9 C25 2, 29 -2, 32 -3 C35 -2, 39 2, 42 9 C45 3, 50 5, 53 13 C46 10, 39 9, 32 9 C25 9, 18 10, 11 13 Z"
            fill="url(#proFireRingOuter)"
          />
          <path
            d="M18 11 C21 6, 25 5, 27 9 C29 3, 31 0, 32 -1 C33 0, 35 3, 37 9 C39 5, 43 6, 46 11 C39 9.5, 25 9.5, 18 11 Z"
            fill="url(#proFireRingInner)"
          />

          {/* Braci ardenti sul bordo inferiore */}
          <path
            d="M12 52 C18 57, 25 59, 32 59 C39 59, 46 57, 52 52 C46 54.5, 39 55.5, 32 55.5 C25 55.5, 18 54.5, 12 52 Z"
            fill="url(#proFireRingOuter)"
          />

          {/* Scintille esterne */}
          <circle cx="20" cy="2" r="1.4" fill="#fef08a" className="animate-ping" />
          <circle cx="45" cy="2" r="1.3" fill="#fde047" />
          <circle cx="3" cy="26" r="1.3" fill="#fb923c" />
          <circle cx="61" cy="26" r="1.3" fill="#fb923c" />
        </svg>
      )}

      {/* ☄️ EFFETTO PRO: SUPERNOVA COMETA COSMICA SUL CONTORNO (5+ BIRRE) */}
      {isComet && (
        <svg
          viewBox="0 0 64 64"
          className="pointer-events-none absolute -inset-3 w-[calc(100%+24px)] h-[calc(100%+24px)] z-20 overflow-visible drop-shadow-[0_0_10px_rgba(56,189,248,0.95)]"
        >
          <defs>
            <linearGradient id="proCometTail" x1="0" y1="1" x2="1" y2="0">
              <stop offset="0%" stopColor="#1d4ed8" stopOpacity="0.2" />
              <stop offset="45%" stopColor="#0ea5e9" stopOpacity="0.9" />
              <stop offset="80%" stopColor="#67e8f9" />
              <stop offset="100%" stopColor="#fef08a" />
            </linearGradient>
            <radialGradient id="proCometCore" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="45%" stopColor="#fef08a" />
              <stop offset="80%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#0284c7" stopOpacity="0" />
            </radialGradient>
          </defs>
          {/* Arco cosmico superiore-sinistro (esterno al bicchiere) */}
          <path
            d="M7 48 C1 32, 8 10, 30 4 C42 1, 51 4, 56 9 C47 7, 34 9, 21 17 C11 24, 8 36, 11 46 Z"
            fill="url(#proCometTail)"
            className="animate-pulse"
          />
          {/* Arco cosmico inferiore-destro (esterno al bicchiere) */}
          <path
            d="M57 16 C63 32, 56 54, 34 60 C22 63, 13 60, 8 55 C17 57, 30 55, 43 47 C53 40, 56 28, 53 18 Z"
            fill="url(#proCometTail)"
            opacity="0.8"
          />
          {/* Nucleo abbagliante della Cometa sull'angolo alto-destro */}
          <circle cx="53" cy="10" r="8" fill="url(#proCometCore)" />
          <path
            d="M53 1 L54.8 7.8 L61.5 10 L54.8 12.2 L53 19 L51.2 12.2 L44.5 10 L51.2 7.8 Z"
            fill="#ffffff"
          />
          {/* Stella secondaria sull'angolo basso-sinistro */}
          <path
            d="M10 49 L11.2 53 L15.2 54.2 L11.2 55.4 L10 59.4 L8.8 55.4 L4.8 54.2 L8.8 53 Z"
            fill="#67e8f9"
          />
          <circle cx="16" cy="7" r="1.5" fill="#fef08a" className="animate-ping" />
          <circle cx="57" cy="48" r="1.4" fill="#bae6fd" />
        </svg>
      )}

      {/* 🥫 PASSAPORTO RUMENO PRO: LATTINA 3D SCHIACCIATA / ACCARTOCCIATA */}
      {showRumenoCan ? (
        <svg viewBox="0 0 48 48" className="w-full h-full relative z-10 drop-shadow-[0_3px_5px_rgba(0,0,0,0.7)]">
          <defs>
            <linearGradient id="crushedCanGreen" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#064e3b" />
              <stop offset="30%" stopColor="#10b981" />
              <stop offset="55%" stopColor="#047857" />
              <stop offset="80%" stopColor="#065f46" />
              <stop offset="100%" stopColor="#022c22" />
            </linearGradient>
            <linearGradient id="crushedDentShadow" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#022c22" />
              <stop offset="50%" stopColor="#064e3b" />
              <stop offset="100%" stopColor="#059669" />
            </linearGradient>
            <linearGradient id="rumenoSilver3D" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#64748b" />
              <stop offset="50%" stopColor="#f8fafc" />
              <stop offset="100%" stopColor="#334155" />
            </linearGradient>
          </defs>

          {/* Corpo lattina schiacciata a metà (sagoma piegata a zig-zag) */}
          <path
            d="M11 11 L34 8 L36 16 L29 23.5 L37 31 L34 41 L13 42 L11 33 L18.5 24.5 L10 17 Z"
            fill="url(#crushedCanGreen)"
            stroke="#6ee7b7"
            strokeWidth="0.9"
            strokeLinejoin="round"
          />

          {/* Conca profonda dell'ammaccatura centrale (effetto schiacciato 3D) */}
          <polygon
            points="10,17 25,19 29,23.5 18.5,24.5"
            fill="url(#crushedDentShadow)"
          />
          <polygon
            points="18.5,24.5 29,23.5 37,31 22,29.5"
            fill="#022c22"
            opacity="0.75"
          />

          {/* Fascia Gialla/Rossa piegata che segue la schiacciatura */}
          <polygon
            points="13.5,19.5 32.5,16.5 29,23.5 34.5,28.5 14,31.5 18.5,24.5"
            fill="#facc15"
          />
          <polygon
            points="14.8,21 31.5,18.2 29,23.5 33.2,27.2 15.2,29.8 18.5,24.5"
            fill="#dc2626"
          />

          {/* Linee di piega metalliche lucide sulla schiacciatura */}
          <path
            d="M10.5 17 L25 19.5 L35.5 16 M18.5 24.5 L29 23.5 M11.5 33 L23 29 L36.5 31"
            stroke="#ecfdf5"
            strokeWidth="1.1"
            strokeLinecap="round"
            fill="none"
            opacity="0.75"
          />

          {/* Bollino "-5" storto per l'urto */}
          <g transform="rotate(-8 24 24.5)">
            <rect x="17.5" y="20.5" width="13" height="7.5" rx="2" fill="#7f1d1d" stroke="#fef08a" strokeWidth="0.9" />
            <text x="24" y="26" textAnchor="middle" fill="#ffffff" fontSize="6" fontWeight="900">-5 PT</text>
          </g>

          {/* Coperchio superiore in alluminio inclinato + foro apertura + linguetta storta */}
          <g transform="rotate(-7 22.5 9.5)">
            <ellipse cx="22.5" cy="9.5" rx="11.5" ry="2.8" fill="url(#rumenoSilver3D)" stroke="#334155" strokeWidth="0.9" />
            <ellipse cx="20" cy="9.5" rx="3.8" ry="1.3" fill="#0f172a" />
            {/* Linguetta sollevata */}
            <path d="M24 9.5 L28 6.5 L30 8 L25.5 10.2 Z" fill="#e2e8f0" stroke="#475569" strokeWidth="0.6" />
          </g>

          {/* Base inferiore in alluminio ammaccata */}
          <path
            d="M12.5 40.5 Q23.5 44 34.5 39.8 L34 42 Q23.5 45.2 13 42.5 Z"
            fill="url(#rumenoSilver3D)"
            stroke="#334155"
            strokeWidth="0.7"
          />

          {/* Goccia di birra che schizza fuori dalla lattina schiacciata */}
          <path d="M16 6 C16 4, 18 3, 18 5 C18 6.5, 16 6.5, 16 6 Z" fill="#fbbf24" />
          <circle cx="14" cy="36" r="1.1" fill="#ffffff" opacity="0.55" />
        </svg>
      ) : (
        <svg viewBox="0 0 48 48" className="w-full h-full relative z-10 drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]">
          <defs>
            {/* Gradienti Liquidi 3D */}
            <linearGradient id="goldWeissGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#d97706" />
              <stop offset="40%" stopColor="#fbbf24" />
              <stop offset="70%" stopColor="#fde047" />
              <stop offset="100%" stopColor="#b45309" />
            </linearGradient>
            <linearGradient id="lagerGoldGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#ca8a04" />
              <stop offset="35%" stopColor="#facc15" />
              <stop offset="65%" stopColor="#fef08a" />
              <stop offset="100%" stopColor="#a16207" />
            </linearGradient>
            <linearGradient id="pilsStrawGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#eab308" />
              <stop offset="45%" stopColor="#fef08a" />
              <stop offset="75%" stopColor="#fef9c3" />
              <stop offset="100%" stopColor="#ca8a04" />
            </linearGradient>
            <linearGradient id="amberIpaGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#9a3412" />
              <stop offset="40%" stopColor="#ea580c" />
              <stop offset="70%" stopColor="#fb923c" />
              <stop offset="100%" stopColor="#7c2d12" />
            </linearGradient>
            <linearGradient id="copperDipaGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#7c2d12" />
              <stop offset="45%" stopColor="#c2410c" />
              <stop offset="75%" stopColor="#f97316" />
              <stop offset="100%" stopColor="#431407" />
            </linearGradient>
            <linearGradient id="rubyBockGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#450a0a" />
              <stop offset="45%" stopColor="#991b1b" />
              <stop offset="70%" stopColor="#dc2626" />
              <stop offset="100%" stopColor="#2a0404" />
            </linearGradient>
            <linearGradient id="trappistGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#292524" />
              <stop offset="45%" stopColor="#78350f" />
              <stop offset="75%" stopColor="#b45309" />
              <stop offset="100%" stopColor="#1c1917" />
            </linearGradient>
            <linearGradient id="stoutBlackGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#09090b" />
              <stop offset="35%" stopColor="#27272a" />
              <stop offset="70%" stopColor="#18181b" />
              <stop offset="100%" stopColor="#000000" />
            </linearGradient>
            <linearGradient id="foam3DGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="65%" stopColor="#f8fafc" />
              <stop offset="100%" stopColor="#cbd5e1" />
            </linearGradient>
            <linearGradient id="warmFoamGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fffbeb" />
              <stop offset="65%" stopColor="#fde68a" />
              <stop offset="100%" stopColor="#d97706" />
            </linearGradient>
            <linearGradient id="glassBaseGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#94a3b8" stopOpacity="0.6" />
              <stop offset="50%" stopColor="#f8fafc" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#64748b" stopOpacity="0.6" />
            </linearGradient>
          </defs>

          {/* 1. WEISS / WEIZEN (VASO BAVARESE CURVO CON NUVOLA DI SCHIUMA 3D) */}
          {effectiveType === 'weiss' && (
            <g>
              {/* Fondo spessore cristallo */}
              <path d="M17.5 39.5 H30.5 L31.5 43.5 H16.5 Z" fill="url(#glassBaseGrad)" />
              {/* Liquido dorato torbido */}
              <path d="M14.5 13 C14 21, 18.5 28, 17.5 39.5 H30.5 C29.5 28, 34 21, 33.5 13 Z" fill="url(#goldWeissGrad)" />
              {/* Schiuma bavarese a 3 cupole */}
              <path d="M13.5 14 C11.5 11, 14 7, 18 8 C19.5 5, 24.5 4.5, 27 7.5 C31 6.5, 36.5 9.5, 34.5 14 C30 15.2, 18 15.2, 13.5 14 Z" fill="url(#foam3DGrad)" />
              {/* Bollicine vive */}
              <circle cx="22" cy="34" r="0.9" fill="#fef9c3" opacity="0.8" />
              <circle cx="25" cy="27" r="1.1" fill="#fef9c3" opacity="0.8" />
              <circle cx="23" cy="20" r="0.9" fill="#ffffff" opacity="0.9" />
              {/* Riflesso curvo del vetro + Contorno */}
              <path d="M16.8 15.5 C16.5 22, 19.8 28, 19.2 38" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" fill="none" opacity="0.65" />
              <path d="M14.2 12 C13.5 21, 18.5 28, 16.5 43.5 H31.5 C29.5 28, 34.5 21, 33.8 12" stroke="#e2e8f0" strokeWidth="1.6" fill="none" strokeLinejoin="round" />
            </g>
          )}

          {/* 2. LAGER CLASSICA (BOCCALE DA PUB CON SFACCETTATURE E GOCCIA DI SCHIUMA) */}
          {effectiveType === 'lager' && (
            <g>
              {/* Manico scolpito */}
              <path d="M33 18.5 H38.5 C40.5 18.5, 41.5 20.5, 41.5 26.5 C41.5 32.5, 40.5 34.5, 38.5 34.5 H33" stroke="#e2e8f0" strokeWidth="3" fill="none" strokeLinejoin="round" />
              <path d="M33 18.5 H38 C39.5 18.5, 40.2 20.5, 40.2 26.5 C40.2 32.5, 39.5 34.5, 38 34.5 H33" stroke="#94a3b8" strokeWidth="1" fill="none" />
              {/* Base in vetro */}
              <rect x="11" y="39" width="22" height="3.5" rx="1.5" fill="url(#glassBaseGrad)" />
              {/* Liquido Lager */}
              <rect x="11" y="15" width="22" height="24.5" rx="1.5" fill="url(#lagerGoldGrad)" />
              {/* Sfaccettature verticali del boccale */}
              <line x1="17" y1="17" x2="17" y2="38" stroke="#fef9c3" strokeWidth="1.5" opacity="0.45" strokeLinecap="round" />
              <line x1="22" y1="17" x2="22" y2="38" stroke="#ca8a04" strokeWidth="1.2" opacity="0.35" strokeLinecap="round" />
              <line x1="27" y1="17" x2="27" y2="38" stroke="#fef9c3" strokeWidth="1.2" opacity="0.4" strokeLinecap="round" />
              {/* Schiuma + colata laterale */}
              <path d="M10 15.5 C9.5 11.5, 13 9, 17 10 C19.5 7, 25 7, 27.5 10 C31 9, 34.5 11.5, 34 15.5 C34 16.5, 31 16.5, 30 16.5 V21 C30 22, 28 22, 28 21 V16.5 H10 Z" fill="url(#foam3DGrad)" />
              {/* Contorno vetro + luce */}
              <rect x="11" y="14" width="22" height="28.5" rx="2.5" stroke="#e2e8f0" strokeWidth="1.7" fill="none" />
              <line x1="13.5" y1="17" x2="13.5" y2="37" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" opacity="0.65" />
            </g>
          )}

          {/* 3. PILSNER / KÖLSCH (CILINDRO STANGE SLANCIATO CON FONDO GHIACCIATO E PERLAGE) */}
          {effectiveType === 'pilsner' && (
            <g>
              {/* Spesso fondo in cristallo ghiacciato */}
              <rect x="17" y="38.5" width="14" height="4.5" rx="1" fill="url(#glassBaseGrad)" />
              <rect x="17" y="39.5" width="14" height="1.5" fill="#bae6fd" opacity="0.6" />
              {/* Liquido paglierino brillante */}
              <rect x="17" y="13" width="14" height="25.5" fill="url(#pilsStrawGrad)" />
              {/* Catene di bollicine perlage */}
              <circle cx="21" cy="35" r="0.8" fill="#ffffff" />
              <circle cx="21.5" cy="29" r="0.9" fill="#ffffff" />
              <circle cx="21" cy="23" r="1" fill="#ffffff" />
              <circle cx="26" cy="33" r="0.9" fill="#ffffff" />
              <circle cx="25.5" cy="26" r="1" fill="#ffffff" />
              <circle cx="26" cy="19" r="0.8" fill="#ffffff" />
              {/* Corona di schiuma compatta */}
              <path d="M16.5 13.5 C16.5 9.5, 19.5 7.5, 24 7.5 C28.5 7.5, 31.5 9.5, 31.5 13.5 Z" fill="url(#foam3DGrad)" />
              {/* Riflesso laser verticale + Contorno */}
              <line x1="19.2" y1="14.5" x2="19.2" y2="37.5" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" opacity="0.75" />
              <rect x="17" y="9.5" width="14" height="33.5" rx="1.2" stroke="#e2e8f0" strokeWidth="1.6" fill="none" />
            </g>
          )}

          {/* 4. OKTOBERFEST (BOCCALE MASSKRUG 1L CON FOSSETTE 3D E MONTAGNA DI SCHIUMA) */}
          {effectiveType === 'keller' && (
            <g>
              {/* Manico gigante da 1 Litro */}
              <path d="M34 18 H40.5 C42.8 18, 43.8 20, 43.8 27.5 C43.8 35, 42.8 37, 40.5 37 H34" stroke="#e2e8f0" strokeWidth="3.4" fill="none" strokeLinejoin="round" />
              {/* Base pesante */}
              <rect x="8.5" y="39.5" width="25.5" height="3.5" rx="2" fill="url(#glassBaseGrad)" />
              {/* Liquido festbier dorato carico */}
              <rect x="8.5" y="15" width="25.5" height="25" rx="2" fill="url(#goldWeissGrad)" />
              {/* Griglia Fossette 3D (Oktoberfest Maßkrug) */}
              {[19, 26.5, 33.5].map((yPos, rIdx) =>
                [11, 18.5, 26].map((xPos, cIdx) => (
                  <rect
                    key={`${rIdx}-${cIdx}`}
                    x={xPos}
                    y={yPos}
                    width="5.8"
                    height="5.5"
                    rx="1.4"
                    fill="#fef08a"
                    fillOpacity="0.18"
                    stroke="#fef9c3"
                    strokeWidth="0.9"
                    opacity="0.75"
                  />
                ))
              )}
              {/* Montagna di schiuma strabordante */}
              <path d="M7.5 15.5 C6.5 11, 10.5 8.5, 14.5 9.5 C17 6, 23 5.5, 26 9 C30 7.5, 36 10, 35 15.5 Z" fill="url(#foam3DGrad)" />
              {/* Riflesso sinistro + Contorno */}
              <line x1="10.8" y1="17" x2="10.8" y2="38.5" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" opacity="0.6" />
              <rect x="8.5" y="14" width="25.5" height="29" rx="3" stroke="#e2e8f0" strokeWidth="1.8" fill="none" />
            </g>
          )}

          {/* 5. IPA ARTIGIANALE (CALICE TEKU ANGOLATO CON STELO IN CRISTALLO) */}
          {effectiveType === 'ipa' && (
            <g>
              {/* Stelo lungo scolpito e piede Teku */}
              <path d="M22.3 30 L22.8 36.5 L21.2 42.2 H26.8 L25.2 36.5 L25.7 30 Z" fill="url(#glassBaseGrad)" stroke="#cbd5e1" strokeWidth="1" />
              <line x1="23.6" y1="30.8" x2="23.6" y2="41.5" stroke="#ffffff" strokeWidth="1.1" strokeLinecap="round" opacity="0.85" />
              <path d="M15.5 43 C18.5 40.8, 29.5 40.8, 32.5 43 Z" fill="url(#glassBaseGrad)" stroke="#e2e8f0" strokeWidth="1.3" />
              {/* Coppa angolata Teku con IPA ambrata */}
              <path d="M16 12.5 L11.5 23.5 L24 31 L36.5 23.5 L32 12.5 Z" fill="url(#amberIpaGrad)" />
              {/* Schiuma densa aromatica */}
              <path d="M15.5 13 C15.5 9.5, 19 8, 24 8 C29 8, 32.5 9.5, 32.5 13 Z" fill="url(#foam3DGrad)" />
              {/* Riflesso geometrico Teku + Contorno */}
              <path d="M17.2 14 L13.8 22.8 L22 28" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.65" />
              <path d="M16.5 9.5 L11.5 23.5 L24 31 L36.5 23.5 L31.5 9.5" stroke="#e2e8f0" strokeWidth="1.6" fill="none" strokeLinejoin="round" />
            </g>
          )}

          {/* 6. SESSION IPA (PINTA NONIC INGLESE CON GOCCE DI CONDENSA) */}
          {effectiveType === 'session_ipa' && (
            <g>
              {/* Fondo cristallo */}
              <path d="M15.8 39.5 H32.2 L31.5 43 H16.5 Z" fill="url(#glassBaseGrad)" />
              {/* Corpo Pinta Nonic con rigonfiamento */}
              <path d="M13.5 13.5 L11.5 18.5 L14 23 L16 40 H32 L34 23 L36.5 18.5 L34.5 13.5 Z" fill="url(#lagerGoldGrad)" />
              {/* Schiuma bianca */}
              <path d="M13 14 C13 10.5, 16.5 8.5, 24 8.5 C31.5 8.5, 35 10.5, 35 14 Z" fill="url(#foam3DGrad)" />
              {/* Riflesso sul rigonfiamento Nonic + gocce di condensa */}
              <path d="M15.2 15 L13.8 18.5 L15.8 22.5 L17.5 38" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" fill="none" opacity="0.65" />
              <circle cx="28" cy="26" r="1" fill="#ffffff" opacity="0.7" />
              <circle cx="26" cy="33" r="1.2" fill="#ffffff" opacity="0.7" />
              <path d="M13.5 10.5 L11.5 18.5 L14 23 L16.2 43 H31.8 L34 23 L36.5 18.5 L34.5 10.5" stroke="#e2e8f0" strokeWidth="1.6" fill="none" strokeLinejoin="round" />
            </g>
          )}

          {/* 7. DIPA - DOUBLE IPA (SNIFTER PANCIUTO CON STELO MASSICCIO) */}
          {effectiveType === 'dipa' && (
            <g>
              {/* Stelo Snifter in cristallo e base */}
              <path d="M21.6 33 L22.5 37.8 L20.8 42.2 H27.2 L25.5 37.8 L26.4 33 Z" fill="url(#glassBaseGrad)" stroke="#cbd5e1" strokeWidth="1.1" />
              <line x1="23.5" y1="34" x2="23.5" y2="41.5" stroke="#ffffff" strokeWidth="1.2" strokeLinecap="round" opacity="0.85" />
              <path d="M15.5 43 C18.5 40.8, 29.5 40.8, 32.5 43 Z" fill="url(#glassBaseGrad)" stroke="#e2e8f0" strokeWidth="1.3" />
              {/* Coppa panciuta Snifter */}
              <path d="M15 14 C10 23, 12.5 34, 24 34 C35.5 34, 38 23, 33 14 Z" fill="url(#copperDipaGrad)" />
              {/* Schiuma avorio */}
              <path d="M14.5 14.5 C14.5 11.2, 18.5 9.5, 24 9.5 C29.5 9.5, 33.5 11.2, 33.5 14.5 Z" fill="url(#warmFoamGrad)" />
              {/* Riflesso curvo sulla pancia */}
              <path d="M16.5 16.5 C13.2 22.5, 14.8 30, 20.5 32" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" fill="none" opacity="0.6" />
              <path d="M15.5 11.5 C9.8 22, 12 34, 24 34 C36 34, 38.2 22, 32.5 11.5" stroke="#e2e8f0" strokeWidth="1.6" fill="none" strokeLinecap="round" />
            </g>
          )}

          {/* 8. ROSSA / DOPPIO MALTO (CALICE THISTLE SCOZZESE CON STELO SCOLPITO) */}
          {effectiveType === 'bock' && (
            <g>
              {/* Stelo Thistle tornito e piede */}
              <path d="M21.8 32.2 L22.6 37.5 L21 42.2 H27 L25.4 37.5 L26.2 32.2 Z" fill="url(#glassBaseGrad)" stroke="#cbd5e1" strokeWidth="1.1" />
              <ellipse cx="24" cy="36.8" rx="2.5" ry="1.1" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="0.7" />
              <line x1="23.5" y1="33" x2="23.5" y2="41.5" stroke="#ffffff" strokeWidth="1.1" strokeLinecap="round" opacity="0.85" />
              <path d="M15.5 43 C18.5 40.8, 29.5 40.8, 32.5 43 Z" fill="url(#glassBaseGrad)" stroke="#e2e8f0" strokeWidth="1.3" />
              {/* Corpo a fiore di cardo (panciuto sotto, stretto a metà e svasato sopra) */}
              <path d="M12.5 13 L15.5 19.5 C11.5 24.5, 13 33, 24 33 C35 33, 36.5 24.5, 32.5 19.5 L35.5 13 Z" fill="url(#rubyBockGrad)" />
              {/* Cuore rubino luminoso al centro */}
              <ellipse cx="24" cy="26" rx="6" ry="4" fill="#ef4444" opacity="0.35" />
              {/* Schiuma nocciola */}
              <path d="M12 13.5 C12 10.2, 16.5 8.5, 24 8.5 C31.5 8.5, 36 10.2, 36 13.5 Z" fill="url(#warmFoamGrad)" />
              {/* Doppio riflesso curvo */}
              <path d="M15 14.5 L17.2 19.5 C14.5 23.5, 15.5 29.5, 20 31" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" fill="none" opacity="0.6" />
              <path d="M12.5 11 L15.5 19.5 C11.5 24.5, 13 33, 24 33 C35 33, 36.5 24.5, 32.5 19.5 L35.5 11" stroke="#e2e8f0" strokeWidth="1.6" fill="none" strokeLinejoin="round" />
            </g>
          )}

          {/* 9. TRIPEL BELGA (CALICE D'ABBAZIA CON STELO E NODO IN CRISTALLO) */}
          {effectiveType === 'triple' && (
            <g>
              {/* Stelo completo con nodo centrale e piede */}
              <path d="M21.8 30.8 L22.6 36.5 L21 42.2 H27 L25.4 36.5 L26.2 30.8 Z" fill="url(#glassBaseGrad)" stroke="#cbd5e1" strokeWidth="1.1" />
              <circle cx="24" cy="36" r="2.4" fill="url(#glassBaseGrad)" stroke="#e2e8f0" strokeWidth="1.1" />
              <line x1="23.5" y1="31.5" x2="23.5" y2="41.5" stroke="#ffffff" strokeWidth="1.1" strokeLinecap="round" opacity="0.85" />
              <path d="M15 43 C18 40.8, 30 40.8, 33 43 Z" fill="url(#glassBaseGrad)" stroke="#e2e8f0" strokeWidth="1.3" />
              {/* Coppa larga dorata */}
              <path d="M11 14 C11 26, 16.5 31.5, 24 31.5 C31.5 31.5, 37 26, 37 14 Z" fill="url(#lagerGoldGrad)" />
              {/* Schiuma belga abbondante */}
              <path d="M10.5 14 C10.5 9.5, 15.5 7, 24 7 C32.5 7, 37.5 9.5, 37.5 14 Z" fill="url(#foam3DGrad)" />
              {/* Bordo dorato reale del calice */}
              <line x1="11" y1="14" x2="37" y2="14" stroke="#facc15" strokeWidth="1.8" />
              {/* Riflesso coppa + Contorno */}
              <path d="M13.8 16 C14 23.5, 17.5 28, 22 29.5" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" fill="none" opacity="0.65" />
              <path d="M11 11.5 C11 25.5, 16.5 31.5, 24 31.5 C31.5 31.5, 37 25.5, 37 11.5" stroke="#e2e8f0" strokeWidth="1.6" fill="none" strokeLinecap="round" />
            </g>
          )}

          {/* 10. TRAPPISTA (COPPA MONASTICA CON STELO MASSICCIO IN CRISTALLO) */}
          {effectiveType === 'trappista' && (
            <g>
              {/* Stelo monastico largo con anello e piede */}
              <path d="M21.2 29.8 L22.4 36 L20.5 42.2 H27.5 L25.6 36 L26.8 29.8 Z" fill="url(#glassBaseGrad)" stroke="#cbd5e1" strokeWidth="1.2" />
              <ellipse cx="24" cy="35.5" rx="3.2" ry="1.6" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="0.9" />
              <line x1="23.4" y1="30.8" x2="23.4" y2="41.5" stroke="#ffffff" strokeWidth="1.2" strokeLinecap="round" opacity="0.85" />
              <path d="M14 43 C18 40.6, 30 40.6, 34 43 Z" fill="url(#glassBaseGrad)" stroke="#e2e8f0" strokeWidth="1.4" />
              {/* Coppa monastica svasata */}
              <path d="M9.5 14.5 C10.5 25.5, 16.5 30.5, 24 30.5 C31.5 30.5, 37.5 25.5, 38.5 14.5 Z" fill="url(#trappistGrad)" />
              {/* Riflesso ambrato centrale */}
              <ellipse cx="24" cy="23" rx="7" ry="4" fill="#d97706" opacity="0.3" />
              {/* Schiuma crema */}
              <path d="M9.5 14.8 C9.5 11, 15.5 9, 24 9 C32.5 9, 38.5 11, 38.5 14.8 Z" fill="url(#warmFoamGrad)" />
              {/* Fascia argento/oro sul bordo */}
              <line x1="9.8" y1="15" x2="38.2" y2="15" stroke="#fde68a" strokeWidth="1.5" />
              <path d="M12.8 17 C13.8 23.5, 17.5 27.5, 22 28.8" stroke="#ffffff" strokeWidth="1.7" strokeLinecap="round" fill="none" opacity="0.55" />
              <path d="M9.5 12.5 C10.5 25.5, 16.5 30.5, 24 30.5 C31.5 30.5, 37.5 25.5, 38.5 12.5" stroke="#e2e8f0" strokeWidth="1.7" fill="none" strokeLinecap="round" />
            </g>
          )}

          {/* 11. STOUT IRLANDESE (PINTA SCURA CON CREMA NITRO VELLUTATA) */}
          {effectiveType === 'stout' && (
            <g>
              {/* Fondo vetro */}
              <path d="M16.2 40 H31.8 L31.2 43 H16.8 Z" fill="url(#glassBaseGrad)" />
              {/* Corpo nero ossidiana */}
              <path d="M13 15 L14.5 19.5 L16.2 40.5 H31.8 L33.5 19.5 L35 15 Z" fill="url(#stoutBlackGrad)" />
              {/* Effetto cascata di azoto sotto la schiuma */}
              <path d="M13.2 15.5 H34.8 L34.2 18 H13.8 Z" fill="#78350f" opacity="0.45" />
              {/* Crema densa Irlandese color avorio/cappuccino */}
              <path d="M12.8 15.5 V11.2 C12.8 9.2, 15.5 8.2, 24 8.2 C32.5 8.2, 35.2 9.2, 35.2 11.2 V15.5 Z" fill="url(#warmFoamGrad)" />
              {/* Riflesso lucido sul vetro scuro */}
              <path d="M15.2 16.5 L16.3 20 L17.8 38.5" stroke="#ffffff" strokeWidth="1.7" strokeLinecap="round" fill="none" opacity="0.5" />
              <path d="M13 10.5 L12.2 16.5 L14.5 20 L16.5 43 H31.5 L33.5 20 L35.8 16.5 L35 10.5" stroke="#cbd5e1" strokeWidth="1.6" fill="none" strokeLinejoin="round" />
            </g>
          )}

          {/* 12. BOCCIONE 66CL PRO (BOTTIGLIA 3D GHIACCIATA STILE PERONI) */}
          {effectiveType === 'boccione' && (
            <g>
              {/* Corpo Bottiglia Marrone 3D */}
              <path
                d="M20.2 6.8 H27.8 L28.8 15 C29.2 18.5, 34 21, 34 25.5 V41 C34 42.6, 32.8 43.8, 31.2 43.8 H16.8 C15.2 43.8, 14 42.6, 14 41 V25.5 C14 21, 18.8 18.5, 19.2 15 L20.2 6.8 Z"
                fill="url(#trappistGrad)"
                stroke="#f59e0b"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
              {/* Tappo a corona zigrinato */}
              <rect x="19.2" y="4.5" width="9.6" height="2.8" rx="1" fill="#facc15" stroke="#b45309" strokeWidth="0.9" />
              {/* Collarino superiore */}
              <path d="M19.6 11 H28.4 L28.8 15 H19.2 Z" fill="#ffffff" stroke="#dc2626" strokeWidth="0.9" />
              <line x1="19.5" y1="13" x2="28.5" y2="13" stroke="#dc2626" strokeWidth="1.5" />
              {/* Etichetta iconica bianca/oro con fascia diagonale rossa */}
              <rect x="15.2" y="24.5" width="17.6" height="13" rx="1.2" fill="#ffffff" stroke="#eab308" strokeWidth="1.3" />
              <path d="M15.8 35 L32.2 27" stroke="#dc2626" strokeWidth="4.2" />
              <text x="24" y="33.2" textAnchor="middle" fill="#ffffff" fontSize="6" fontWeight="900">66cl</text>
              {/* Riflesso vetro e goccioline ghiacciate */}
              <path d="M16.8 21.5 V40.5" stroke="#fde68a" strokeWidth="1.5" strokeLinecap="round" opacity="0.55" />
              <circle cx="30.5" cy="21" r="1" fill="#bae6fd" opacity="0.85" />
              <circle cx="29" cy="39.5" r="1.1" fill="#bae6fd" opacity="0.85" />
            </g>
          )}
        </svg>
      )}
      {isChristmasSeason() && (
        <SantaHatOverlay className="-top-[22%] -left-[16%] w-[64%] h-[64%] -rotate-12" />
      )}
    </div>
  );
}

// --- DISEGNI PERSONALIZZATI PER L'ALBO D'ORO ---
function AlboDrawing({ type }) {
  if (type === 'goat') {
    return (
      <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-500/30 to-yellow-900/40 border-2 border-amber-400 flex flex-col items-center justify-center shadow-lg shrink-0 relative">
        <span className="text-2xl leading-none">🐐</span>
        <span className="text-[8px] font-black uppercase bg-amber-400 text-slate-950 px-1.5 rounded-full mt-0.5">GOAT</span>
      </div>
    );
  }
  if (type === 'lemans') {
    return (
      <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-sky-500/30 to-blue-950/50 border-2 border-sky-400 flex flex-col items-center justify-center shadow-lg shrink-0 relative">
        <span className="text-2xl leading-none">⏱️</span>
        <span className="text-[8px] font-black uppercase bg-sky-400 text-slate-950 px-1.5 rounded-full mt-0.5">24H</span>
      </div>
    );
  }
  if (type === 'idrovora') {
    return (
      <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500/30 to-teal-950/50 border-2 border-emerald-400 flex flex-col items-center justify-center shadow-lg shrink-0 relative">
        <span className="text-2xl leading-none">⛽</span>
        <span className="text-[8px] font-black uppercase bg-emerald-400 text-slate-950 px-1.5 rounded-full mt-0.5">MAX L</span>
      </div>
    );
  }
  return (
    <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-pink-500/25 to-purple-950/50 border-2 border-pink-400/80 flex flex-col items-center justify-center shadow-lg shrink-0 relative">
      <svg viewBox="0 0 36 36" className="w-7 h-7 drop-shadow">
        {/* Corpo bicchiere di plastica bianca semi-trasparente (leggermente stropicciato) */}
        <path
          d="M8.5 6.5 L11.2 30.5 C11.4 31.8, 24.6 31.8, 24.8 30.5 L27.5 6.5 Z"
          fill="#f8fafc"
          fillOpacity="0.88"
          stroke="#cbd5e1"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        {/* Classiche righe orizzontali zigrinate da bicchierino scadente + piega plastica */}
        <line x1="10.2" y1="13" x2="25.8" y2="13" stroke="#94a3b8" strokeWidth="1" opacity="0.7" />
        <line x1="10.6" y1="16.5" x2="25.4" y2="16.5" stroke="#94a3b8" strokeWidth="1" opacity="0.7" />
        <line x1="11.0" y1="20" x2="25.0" y2="20" stroke="#94a3b8" strokeWidth="1" opacity="0.7" />
        <path d="M14 23 L17.5 25.5 L15 28.5" stroke="#94a3b8" strokeWidth="1.1" fill="none" strokeLinecap="round" opacity="0.65" />
        {/* Riflesso verticale plastica */}
        <line x1="12.5" y1="8.5" x2="13.8" y2="29" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" opacity="0.9" />
        {/* Bordo superiore arrotolato tipico dei bicchieri usa e getta */}
        <ellipse cx="18" cy="6.5" rx="10.2" ry="2.2" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.2" />
        <ellipse cx="18" cy="6.5" rx="8.6" ry="1.3" fill="#e2e8f0" />
      </svg>
      <span className="text-[8px] font-black uppercase bg-pink-400 text-slate-950 px-1.5 rounded-full mt-0.5">BIO</span>
    </div>
  );
}

// --- CONFIGURAZIONE DISCLAIMER PERSONALI DEL GIORNO ---
const PERSONAL_DISCLAIMERS = {
  1: {
    badge: '1ª Birra del Giorno',
    emoji: '🍻',
    title: 'Alla salute!',
    message: 'Prima birra della giornata messa a referto! Il motore è ufficialmente entrato in temperatura.',
    buttonText: 'Daje tutta! 🍺',
    theme: 'from-amber-500/30 via-slate-900 to-slate-950 border-amber-400 text-amber-300'
  },
  2: {
    badge: '2ª Birra del Giorno',
    emoji: '⚽🔥',
    title: 'Doppietta, bravo bomber!',
    message: 'Seconda stappata di giornata: passo gara deciso e freddezza sotto porta da vero attaccante di razza!',
    buttonText: 'Puntiamo alla tripletta! 🚀',
    theme: 'from-emerald-500/30 via-slate-900 to-slate-950 border-emerald-400 text-emerald-300'
  },
  3: {
    badge: '3ª Birra del Giorno',
    emoji: '🧐🚨',
    title: 'Ehi calmo, vuoi diventare Mario?',
    message: 'Siamo già alla terza birra di oggi... dalla panchina il mister inizia a guardarti con una certa preoccupazione!',
    buttonText: 'Tranquilli, reggo il passo! 😎',
    theme: 'from-purple-500/30 via-slate-900 to-slate-950 border-purple-400 text-purple-300'
  }
};

// --- OPZIONI SALA VAR ---
// --- OPZIONI SALA VAR ---
const VAR_PENALTY_OPTIONS = [
  {
    id: 'yellow',
    label: '🟨 Cartellino giallo: foto a metà / non allo stappo -2pt',
    desc: 'Birra, calice o drink fotografato quando è già bevuto a metà o quasi finito anziché allo stappo (-2 pt e 1 Cartellino Giallo).',
    penaltyPts: 2
  },
  {
    id: 'simulation',
    label: '🚨 Simulazione: info/bonus falsi o foto vuota -5pt',
    desc: 'Qualsiasi dato o bonus sbagliato/falso (es. segna 0,5L ma è 33cl, attiva "Sempre noi" in 2, pioggia da casa) o foto vuota/riciclata (-5 pt).',
    penaltyPts: 5
  },
  {
    id: 'red',
    label: '🟥 Cartellino rosso: birra analcolica/radler -10pt',
    desc: 'Tradimento del regolamento: beve analcolica o radler spacciandola per birra (-10 pt e 1 Cartellino Rosso).',
    penaltyPts: 10
  }
];

// --- ORARI E CONTROLLI LIVE ---
const checkGocciaWindow = () => {
  const now = new Date();
  const totalMinutes = now.getHours() * 60 + now.getMinutes();
  const startMinutes = 7 * 60; // 07:00
  const endMinutes = 12 * 60 + 30; // 12:30
  const isOpen = totalMinutes >= startMinutes && totalMinutes <= endMinutes;
  const isTooEarly = totalMinutes < startMinutes;
  return { isOpen, isTooEarly };
};

const checkCaptainWindow = () => {
  const now = new Date();
  const day = now.getDay();
  const hour = now.getHours();
  const isFriOrSat = day === 5 || day === 6;
  const isBefore20 = hour < 20;
  const isOpen = isFriOrSat && isBefore20;

  const dayNames = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'];
  let reason = '';
  if (!isFriOrSat) {
    reason = `Oggi è ${dayNames[day]}: attivabile solo Venerdì e Sabato entro le 20:00`;
  } else if (!isBefore20) {
    reason = 'Sono passate le 20:00! Tempo scaduto per dichiarare il Capitano stasera';
  }
  return { isOpen, reason };
};

const getCurrentWeekKey = () => {
  const now = new Date();
  const startOfYear = new Date(now.getFullYear(), 0, 1);
  const pastDays = Math.floor((now - startOfYear) / 86400000);
  const weekNum = Math.ceil((pastDays + startOfYear.getDay() + 1) / 7);
  return `${now.getFullYear()}-W${weekNum}`;
};

const getTodayDateKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

// --- MAZZO DELLE 10 MISSIONI SETTIMANALI (SLOT MACHINE) ---
const MISSION_DURATION_MS = 14 * 60 * 60 * 1000; // 14 ore di tempo (copre dall'aperitivo alle 05:00 di notte)

const WEEKLY_MISSIONS = [
  {
    id: 'uno_due',
    icon: '⚡',
    title: 'Uno-Due Fulmineo',
    desc: 'Carica 2 birre da almeno 50cl entro 10 minuti l\'una dall\'altra (vale il momento del caricamento).',
    bonusPts: 2.0,
    badgeLabel: '+2 pt'
  },
  {
    id: 'tripletta',
    icon: '🚀',
    title: 'Tripletta d\'Assalto',
    desc: 'Carica 3 birre entro 30 minuti dallo stappo della prima.',
    bonusPts: 3.5,
    badgeLabel: '+3.5 pt'
  },
  {
    id: 'scala_reale',
    icon: '🃏',
    title: 'Scala Reale Alcolica',
    desc: 'Stappa in ordine crescente di gradazione: 1ª Leggera (≤5,6°), 2ª Media (5,6°–7,5°), 3ª Forte (>7,5°).',
    bonusPts: 3.0,
    badgeLabel: '+3 pt'
  },
  {
    id: 'tre_mondi',
    icon: '🌍',
    title: 'Giro dei 3 Mondi',
    desc: 'Stappa nella stessa serata 3 tipologie diverse di birra (es. Classica, IPA/Stout e Trappista).',
    bonusPts: 3.0,
    badgeLabel: '+3 pt'
  },
  {
    id: 'super_peroni',
    icon: '🍾',
    title: 'Super Peroni',
    desc: 'Scolati 2 Boccioni da 66cl entro 40 minuti l\'uno dall\'altro.',
    bonusPts: 2.5,
    badgeLabel: '+2.5 pt'
  },
  {
    id: 'frate_supremo',
    icon: '⛪',
    title: 'Frate Supremo',
    desc: 'Stappa una Trappista / Tripel / Quadrupel di gradazione Forte (>7,5°) da almeno 50cl.',
    bonusPts: 2.0,
    badgeLabel: '+2 pt'
  },
  {
    id: 'redenzione',
    icon: '🥫✨',
    title: 'Redenzione',
    desc: 'Bevi un Passaporto Rumeno (-5pt) ed entro 90 min riscattati con un\'Artigianale o Alla Spina: azzera il -5 e ti dà +1 pt!',
    bonusPts: 6.0, // +5 pt annullano il malus del Rumeno + 1 pt netto di premio
    badgeLabel: 'Azzera -5 e dà +1 pt'
  },
  {
    id: 'chiusura_locale',
    icon: '🌙',
    title: 'Chiusura del Locale',
    desc: 'Stappa una birra da almeno 50cl tra le 02:00 e le 05:00 di notte.',
    bonusPts: 2.5,
    badgeLabel: '+2.5 pt'
  },
  {
    id: 'miracolo_panchina',
    icon: '🪑🍻',
    title: 'Miracolo in Panchina',
    desc: 'Fai un brindisi taggando nella foto un membro con il bollino Panchinaro (a secco da 5+ giorni).',
    bonusPts: 3.0,
    badgeLabel: '+3 pt'
  },
  {
    id: 'maratona',
    icon: '🏃‍♂️🍺',
    title: 'Maratona',
    desc: 'Stappa una birra in fascia aperitivo (prima delle 19:30) e un\'altra a notte fonda (dopo l\'01:30).',
    bonusPts: 3.5,
    badgeLabel: '+3.5 pt'
  }
];

const formatMissionTimeLeft = (expiresAtMs, nowMs) => {
  if (!expiresAtMs) return '14h 00m';
  const diff = Number(expiresAtMs) - nowMs;
  if (diff <= 0) return 'Scaduta';
  const hrs = Math.floor(diff / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  return `${hrs}h ${String(mins).padStart(2, '0')}m`;
};

const evaluateMissionProgress = (missionId, logs = [], onlyApproved = false) => {
  const validLogs = onlyApproved
    ? (logs || []).filter(d => d && d.approved === true)
    : (logs || []);
  const beers = validLogs.filter(d => d && d.category === 'birra');

  if (missionId === 'uno_due') {
    const bigBeers = beers.filter(d => Number(d.liters || 0) >= 0.5);
    for (let i = 1; i < bigBeers.length; i++) {
      if ((bigBeers[i].ts - bigBeers[i - 1].ts) <= 10 * 60 * 1000) {
        return { completed: true, progressText: '2/2 birre ≥50cl in 10 min!' };
      }
    }
    return {
      completed: false,
      progressText: bigBeers.length >= 1
        ? '1/2 birra ≥50cl caricata (Hai 10 min per la 2ª!)'
        : '0/2 birre da almeno 50cl (entro 10 min)'
    };
  }

  if (missionId === 'tripletta') {
    for (let i = 2; i < beers.length; i++) {
      if ((beers[i].ts - beers[i - 2].ts) <= 30 * 60 * 1000) {
        return { completed: true, progressText: '3/3 birre in 30 min!' };
      }
    }
    return {
      completed: false,
      progressText: `${Math.min(2, beers.length)}/3 birre caricate (entro 30 min dalla 1ª)`
    };
  }

  if (missionId === 'scala_reale') {
    let step = 0;
    for (const b of beers) {
      if (step === 0 && b.abvTier === 'leggera') step = 1;
      else if (step === 1 && b.abvTier === 'media') step = 2;
      else if (step === 2 && b.abvTier === 'forte') step = 3;
    }
    return {
      completed: step >= 3,
      progressText: step === 0
        ? '0/3 • Inizia con una Leggera (≤5,6°)'
        : step === 1
        ? '1/3 • Ora stappa una Media (5,6°–7,5°)'
        : step === 2
        ? '2/3 • Chiudi con una Forte (>7,5°)!'
        : '3/3 Scala Reale completata!'
    };
  }

  if (missionId === 'tre_mondi') {
    const styles = new Set(beers.map(b => b.beerTypeTier).filter(Boolean));
    return {
      completed: styles.size >= 3,
      progressText: `${styles.size}/3 tipologie diverse stappate`
    };
  }

  if (missionId === 'super_peroni') {
    const boccioni = beers.filter(b => b.format === 'boccione66');
    for (let i = 1; i < boccioni.length; i++) {
      if ((boccioni[i].ts - boccioni[i - 1].ts) <= 40 * 60 * 1000) {
        return { completed: true, progressText: '2/2 Boccioni da 66cl in 40 min!' };
      }
    }
    return {
      completed: false,
      progressText: boccioni.length >= 1
        ? '1/2 Boccione 66cl (Hai 40 min per il 2°!)'
        : '0/2 Boccioni da 66cl (entro 40 min)'
    };
  }

  if (missionId === 'frate_supremo') {
    const ok = beers.some(b => b.beerTypeTier === 'trappista' && b.abvTier === 'forte' && Number(b.liters || 0) >= 0.5);
    return {
      completed: ok,
      progressText: ok ? '1/1 Frate Supremo completato!' : '0/1 Trappista Forte (>7,5°) da almeno 50cl'
    };
  }

  if (missionId === 'redenzione') {
    let hasRumeno = false;
    for (let i = 0; i < beers.length; i++) {
      if (beers[i].qualityTier === 'rumeno') {
        hasRumeno = true;
        for (let j = i + 1; j < beers.length; j++) {
          const isCraftOrDraft = beers[j].qualityTier === 'artigianale' || beers[j].qualityTier === 'spina';
          if (isCraftOrDraft && (beers[j].ts - beers[i].ts) <= 90 * 60 * 1000) {
            return { completed: true, progressText: '2/2 Redenzione compiuta!' };
          }
        }
      }
    }
    return {
      completed: false,
      progressText: hasRumeno
        ? '1/2 Rumeno bevuto! Ora Artigianale o Spina entro 90 min'
        : '0/2 • Step 1: Stappa un Passaporto Rumeno'
    };
  }

  if (missionId === 'chiusura_locale') {
    const ok = beers.some(b => {
      if (Number(b.liters || 0) < 0.5) return false;
      const hr = new Date(b.ts).getHours();
      return hr >= 2 && hr < 5;
    });
    return {
      completed: ok,
      progressText: ok ? '1/1 Chiusura del Locale completata!' : '0/1 Birra ≥50cl tra le 02:00 e le 05:00'
    };
  }

  if (missionId === 'miracolo_panchina') {
    const ok = validLogs.some(d => d && d.hasTaggedBench);
    return {
      completed: ok,
      progressText: ok ? '1/1 Panchinaro riportato in campo!' : '0/1 Tagga un Panchinaro nella foto'
    };
  }

  if (missionId === 'maratona') {
    const hasAperitivo = beers.some(b => {
      const dt = new Date(b.ts);
      const mins = dt.getHours() * 60 + dt.getMinutes();
      return mins >= 7 * 60 && mins <= 19 * 60 + 30;
    });
    const hasNight = beers.some(b => {
      const dt = new Date(b.ts);
      const mins = dt.getHours() * 60 + dt.getMinutes();
      return mins >= 1 * 60 + 30 && mins <= 6 * 60;
    });
    const done = hasAperitivo && hasNight;
    return {
      completed: done,
      progressText: done
        ? '2/2 Maratona completata!'
        : `${(hasAperitivo ? 1 : 0) + (hasNight ? 1 : 0)}/2 • ${hasAperitivo ? '✅ Aperitivo ok • Manca dopo l\'01:30' : '1ª entro le 19:30 • 2ª dopo l\'01:30'}`
    };
  }

  return { completed: false, progressText: 'In corso' };
};

// Aggiorna lo stato della missione quando una foto viene confermata (2/2) o rimossa/bocciata in Sala VAR
const applyMissionVarDecision = (member, beerId, decision, nowMs = Date.now()) => {
  const activeM = member?.activeMission;
  if (!activeM || activeM.status !== 'active') {
    return { updatedMission: activeM, bonusAwarded: 0, completedDef: null };
  }

  const currentLogs = activeM.logs || [];
  if (!currentLogs.some(l => l && l.beerId === beerId)) {
    return { updatedMission: activeM, bonusAwarded: 0, completedDef: null };
  }

  if (decision === 'remove') {
    const nextLogs = currentLogs.filter(l => l && l.beerId !== beerId);
    return {
      updatedMission: { ...activeM, logs: nextLogs },
      bonusAwarded: 0,
      completedDef: null
    };
  }

  // decision === 'approve': segna questa birra come confermata dal VAR mantenendo l'orario di scatto originale (ts)!
  const nextLogs = currentLogs.map(l => (l && l.beerId === beerId ? { ...l, approved: true } : l));
  const checkApproved = evaluateMissionProgress(activeM.id, nextLogs, true);

  if (checkApproved.completed) {
    const mDef = WEEKLY_MISSIONS.find(x => x.id === activeM.id) || null;
    const bonusPts = Number(mDef?.bonusPts || 0);
    return {
      updatedMission: {
        ...activeM,
        logs: nextLogs,
        status: 'completed',
        completedAtMs: nowMs
      },
      bonusAwarded: bonusPts,
      completedDef: mDef
    };
  }

  return {
    updatedMission: { ...activeM, logs: nextLogs },
    bonusAwarded: 0,
    completedDef: null
  };
};

// --- GESTIONE AUTOMATICA SCADENZA 4 ORE CAPITANO + MISSIONI SLOT (-2 PT) ---
const settleExpiredCaptainsInLeague = (leagueObj, nowMs) => {
  if (!leagueObj || !leagueObj.members) return { updatedLeague: leagueObj, changed: false, events: [] };

  let changed = false;
  const events = [];
  const captainNewsItems = [];
  let currentFeed = [...(leagueObj.feed || [])];
  let currentHistory = [...(leagueObj.history || [])];

  const rawGazzetta = leagueObj.gazzetta || [];
  let currentGazzetta = filterActiveGazzettaNews(rawGazzetta, nowMs);
  

  const prevSorted = [...(leagueObj.members || [])].sort((a, b) => b.points - a.points);
  const prevLeader = prevSorted[0];

  const updatedMembers = leagueObj.members.map(m => {
    let nextM = m;

    // 1. Controllo scadenza Missione Slot Machine (-2 pt solo se non ci sono birre della missione in attesa di VAR!)
    if (nextM.activeMission && nextM.activeMission.status === 'active' && nextM.activeMission.expiresAtMs && nowMs >= Number(nextM.activeMission.expiresAtMs)) {
      const mLogs = nextM.activeMission.logs || [];
      const hasPendingVarForMission = mLogs.some(
        l => l && !l.approved && currentFeed.some(f => f.id === l.beerId)
      );

      if (!hasPendingVarForMission) {
        changed = true;
        const mDef = WEEKLY_MISSIONS.find(x => x.id === nextM.activeMission.id);
        const timeStr = new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
        const dateStr = new Date().toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' });
        captainNewsItems.push({
          id: `news_mission_fail_${nextM.id}_${nowMs}`,
          category: `IMPREVISTO FALLITO: -2 PT A ${nextM.name.toUpperCase()}!`,
          icon: '🎰',
          badgeColor: 'bg-red-600 text-white',
          text: `${nextM.name} ha sfidato la Slot Machine con la missione "${mDef?.title || 'Imprevisto'}" ma non l'ha completata in tempo: -2 punti di penalità!`,
          timestamp: timeStr,
          dateLabel: dateStr,
          createdAtMs: nowMs
        });
        currentHistory.unshift({
          id: `pen_mission_${nextM.id}_${nowMs}`,
          playerId: nextM.id,
          playerName: nextM.name,
          beerName: `Malus Missione Fallita (${mDef?.title || 'Slot'})`,
          points: -2,
          liters: 0,
          isPenalty: true,
          hasPhoto: false,
          photoUrl: null,
          timestampMs: nowMs,
          dateStr,
          timeStr
        });
        nextM = {
          ...nextM,
          points: Number((nextM.points - 2).toFixed(1)),
          weekendPts: Number(((nextM.weekendPts || 0) - 2).toFixed(1)),
          activeMission: {
            ...nextM.activeMission,
            status: 'failed'
          }
        };
      }
    }

    // 2. Controllo scadenza 4 ore Capitano
    if (!nextM.captainActive || !nextM.captainExpiresAtMs) return nextM;

    const confirmedCount = nextM.captainBeers || 0;
    const isTimeExpired = nowMs >= Number(nextM.captainExpiresAtMs);

    if (confirmedCount < 4 && !isTimeExpired) return nextM;

    const pendingCapBeersInVar = currentFeed.filter(b => isCaptainBeerForUser(b, nextM.id));
    if (confirmedCount < 4 && (confirmedCount + pendingCapBeersInVar.length) >= 4) {
      return nextM;
    }

    changed = true;
    const timeStr = new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    const dateStr = new Date().toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' });

    if (confirmedCount >= 4) {
      const vaultPts = Number((nextM.captainVaultPoints || 0).toFixed(1));
      const vaultLiters = Number((nextM.captainVaultLiters || 0).toFixed(2));
      events.push({
        type: 'success',
        playerName: nextM.name,
        pts: vaultPts
      });
      captainNewsItems.push({
        id: `news_cap_poker_${nextM.id}_${nowMs}`,
        category: `POKER DEL CAPITANO: ${nextM.name.toUpperCase()}!`,
        icon: '⚽',
        badgeColor: 'bg-amber-400 text-slate-950',
        text: `Il Capitano mantiene altissime le aspettative e si scola 4 birre in meno di 4 ore! ${nextM.name} domina la serata, incassa i punti raddoppiati e si prende la standing ovation di tutto il locale!`,
        timestamp: timeStr,
        dateLabel: dateStr,
        createdAtMs: nowMs
      });
      return {
        ...nextM,
        captainActive: false,
        captainExpiresAtMs: null,
        captainBeers: 0,
        captainBeersSubmitted: 0,
        captainVaultPoints: 0,
        captainVaultLiters: 0,
        points: Number((nextM.points + vaultPts).toFixed(1)),
        weekendPts: Number((nextM.weekendPts + vaultPts).toFixed(1)),
        beers: (nextM.beers || 0) + 4,
        liters: Number(((nextM.liters || (nextM.beers || 0) * 0.5) + vaultLiters).toFixed(2))
      };
    } else {
      currentFeed = currentFeed.reduce((acc, b) => {
        if (!isCaptainBeerForUser(b, nextM.id)) {
          acc.push(b);
          return acc;
        }
        if (Array.isArray(b.participants) && b.participants.length > 1) {
          const remaining = b.participants.filter(p => p && p.id !== nextM.id);
          if (remaining.length > 0) {
            const newOwner = b.playerId === nextM.id ? remaining[0] : null;
            acc.push({
              ...b,
              playerId: newOwner ? newOwner.id : b.playerId,
              playerName: newOwner ? newOwner.name : b.playerName,
              glassType: newOwner ? (newOwner.glassType || b.glassType) : b.glassType,
              isCaptainBeer: remaining.some(p => p.isCaptainBeer),
              participants: remaining,
              taggedIds: remaining.slice(1).map(p => p.id),
              taggedNames: remaining.slice(1).map(p => p.name)
            });
          }
        }
        return acc;
      }, []);
      const capStartMs = Number(nextM.captainStartedAtMs || (Number(nextM.captainExpiresAtMs) - 4 * 3600000));
      // Azzera i punti delle birre del Capitano fallito anche nello storico mensile e registra il -20 pt
      currentHistory = currentHistory.map(h => {
        if (h && h.playerId === nextM.id && h.isCaptainBeer && Number(h.timestampMs || 0) >= capStartMs) {
          return { ...h, points: 0, liters: 0, isFailedCaptain: true };
        }
        return h;
      });
      currentHistory.unshift({
        id: `pen_cap_${nextM.id}_${nowMs}`,
        playerId: nextM.id,
        playerName: nextM.name,
        beerName: 'Malus Disfatta Capitano (-20 pt)',
        points: -20,
        liters: 0,
        isPenalty: true,
        hasPhoto: false,
        photoUrl: null,
        timestampMs: nowMs,
        dateStr,
        timeStr
      });
      events.push({
        type: 'fail',
        playerName: nextM.name,
        confirmedCount
      });
      captainNewsItems.push({
        id: `news_cap_fail_${nextM.id}_${nowMs}`,
        category: `DISFATTA CAPITANO: PIOGGIA DI FISCHI PER ${nextM.name.toUpperCase()}!`,
        icon: '📢',
        badgeColor: 'bg-red-600 text-white',
        text: `${nextM.name} non mantiene le aspettative e si ferma sul più bello! Tempo scaduto, fascia ritirata tra i fischi assordanti della tifoseria e stangata da -20 punti in classifica!`,
        timestamp: timeStr,
        dateLabel: dateStr,
        createdAtMs: nowMs
      });
      return {
        ...nextM,
        captainActive: false,
        captainExpiresAtMs: null,
        captainBeers: 0,
        captainBeersSubmitted: 0,
        captainVaultPoints: 0,
        captainVaultLiters: 0,
        points: Number((nextM.points - 20).toFixed(1)),
        weekendPts: Number((nextM.weekendPts - 20).toFixed(1))
      };
    }
  });

  if (!changed) return { updatedLeague: leagueObj, changed: false, events: [] };

  if (captainNewsItems.length > 0) {
    currentGazzetta = filterActiveGazzettaNews([...captainNewsItems, ...currentGazzetta], nowMs);
  }

  if (updatedMembers.length > 1) {
    const newSorted = [...updatedMembers].sort((a, b) => b.points - a.points);
    const newLeader = newSorted[0];
    if (prevLeader && newLeader && prevLeader.id !== newLeader.id) {
      const overtakeNews = {
        id: 'news_sorpasso_cap_' + nowMs,
        category: 'SORPASSO IN CURVA',
        icon: '🏎️',
        badgeColor: 'bg-emerald-500 text-slate-950',
        text: `${newLeader.name} si prende la Pole Position della lega (${newLeader.points} pt)! ${prevLeader.name} scivola dietro e mastica amaro!`,
        timestamp: new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }),
        dateLabel: new Date().toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' }),
        createdAtMs: nowMs
      };
      currentGazzetta = filterActiveGazzettaNews([overtakeNews, ...currentGazzetta], nowMs);
    }
  }

  return {
    updatedLeague: {
      ...leagueObj,
      members: updatedMembers,
      feed: currentFeed,
      history: currentHistory,
      gazzetta: currentGazzetta
    },
    changed: true,
    events
  };
};

// --- LEGA DEMO DI DEFAULT ---
const DEFAULT_LEAGUES = [
  {
    id: 'SN-2026',
    name: 'Lega Storica Sempre Noi',
    adminId: 'usr_manolo',
    members: [
      { id: 'u1', name: 'Manolo', glassType: 'trappista', points: 54.5, weekendPts: 21.0, beers: 7, liters: 3.8, yellowCards: 1, redCards: 0, captainActive: false, captainBeers: 0, captainBeersSubmitted: 0, captainVaultPoints: 0, captainVaultLiters: 0, captainExpiresAtMs: null, captainWeekUsed: null, rumenoUntil: null, lastDrinkAtMs: Date.now() - 3600000, dailyDate: '', dailyCount: 0 },
      { id: 'u2', name: 'Marco', glassType: 'ipa', points: 46.0, weekendPts: 17.5, beers: 6, liters: 3.0, yellowCards: 0, redCards: 0, captainActive: true, captainBeers: 2, captainBeersSubmitted: 2, captainVaultPoints: 26.0, captainVaultLiters: 1.0, captainExpiresAtMs: Date.now() + 8 * 3600000, captainWeekUsed: '2026-W46', rumenoUntil: null, lastDrinkAtMs: Date.now() - 7200000, dailyDate: '', dailyCount: 0 },
      { id: 'u3', name: 'Andrea', glassType: 'stout', points: 38.0, weekendPts: 12.0, beers: 5, liters: 2.5, yellowCards: 0, redCards: 0, captainActive: false, captainBeers: 0, captainBeersSubmitted: 0, captainVaultPoints: 0, captainVaultLiters: 0, captainExpiresAtMs: null, captainWeekUsed: null, rumenoUntil: null, lastDrinkAtMs: Date.now() - 86400000, dailyDate: '', dailyCount: 0 },
      { id: 'u4', name: 'Luca', glassType: 'lager', points: 21.5, weekendPts: 6.0, beers: 4, liters: 1.6, yellowCards: 1, redCards: 1, captainActive: false, captainBeers: 0, captainBeersSubmitted: 0, captainVaultPoints: 0, captainVaultLiters: 0, captainExpiresAtMs: null, captainWeekUsed: null, rumenoUntil: null, lastDrinkAtMs: Date.now() - 6 * 86400000, dailyDate: '', dailyCount: 0 }
    ],
    history: [],
    gazzetta: [
      {
        id: 'news_init_1',
        category: 'SORPASSO IN CURVA',
        icon: '🏎️',
        badgeColor: 'bg-emerald-500 text-slate-950',
        text: 'Manolo si prende la Pole Position della lega (54.5 pt)! Marco insegue a ruota e prepara il controsorpasso!',
        timestamp: '19:45',
        dateLabel: 'Oggi',
        createdAtMs: Date.now() - 3600000
      }
    ],
    feed: [
      {
        id: 'b101',
        playerId: 'u1',
        playerName: 'Manolo',
        glassType: 'trappista',
        beerName: 'Keller Non Filtrata',
        formatId: 'spina50',
        liters: 0.5,
        formatLabel: 'Media 50cl (+5pt)',
        abvLabel: 'Leggera fino a 5,6° (x1.0)',
        styleLabel: 'Alla spina (+3pt)',
        isRumeno: false,
        isCaptainBeer: false,
        points: 8.0,
        timestamp: '18 min fa',
        location: 'Scatto Live Verificato',
        photoUrl: 'https://images.unsplash.com/photo-1535958636474-b021ee887b13?auto=format&fit=crop&w=600&q=80',
        bonuses: [],
        approvals: ['u2'],
        varVotes: [
          { voterId: 'u3', voterName: 'Andrea', reasonId: 'simulation', reasonLabel: '🚨 Simulazione in area: info/bonus falsi o foto vuota -5pt' }
        ],
        status: 'pending_var'
      }
    ]
  }
];

export default function App() {
  const [accounts, setAccounts] = useState(() => safeGetStorage('sempre_noi_accounts_db', []));
  const [currentUser, setCurrentUser] = useState(() => safeGetStorage('sempre_noi_active_user', null));
  const [savedCreds, setSavedCreds] = useState(() => safeGetStorage('sempre_noi_remembered_creds', { username: '', password: '' }));

  const [authMode, setAuthMode] = useState('login');
  const [authUsername, setAuthUsername] = useState(savedCreds?.username || '');
  const [authPassword, setAuthPassword] = useState(savedCreds?.password || '');
  const [rememberMe, setRememberMe] = useState(true);

  const [leagues, setLeagues] = useState(() => safeGetStorage('sempre_noi_leagues_v3', DEFAULT_LEAGUES));
  const [activeLeagueId, setActiveLeagueId] = useState(null);
  const [showCreateLeagueModal, setShowCreateLeagueModal] = useState(false);
  const [showJoinLeagueModal, setShowJoinLeagueModal] = useState(false);
  const [leagueToDelete, setLeagueToDelete] = useState(null);
  const [newLeagueName, setNewLeagueName] = useState('');
  const [joinLeagueCode, setJoinLeagueCode] = useState('');
  const [joinLeagueCustomName, setJoinLeagueCustomName] = useState('');
  const [copiedType, setCopiedType] = useState(null);

  // Tab: 'classifica' | 'stappa' | 'var' | 'albo' | 'chiosco'
  const [activeTab, setActiveTab] = useState('classifica');
  const [toastMessage, setToastMessage] = useState(null);
  const [showGlassPicker, setShowGlassPicker] = useState(false);
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [rulesPage, setRulesPage] = useState('intro');
  const [clockTick, setClockTick] = useState(Date.now());
  const [personalDisclaimer, setPersonalDisclaimer] = useState(null);
  const [showGazzettaModal, setShowGazzettaModal] = useState(false);
  const [breakingNewsAlert, setBreakingNewsAlert] = useState(null);

  const [readNewsByLeague, setReadNewsByLeague] = useState(() => safeGetStorage('sempre_noi_read_gazzetta_map', {}));
 const [albumPhotosMap, setAlbumPhotosMap] = useState({});
  const [isLoadingAlbum, setIsLoadingAlbum] = useState(false);
  const [varPhotosMap, setVarPhotosMap] = useState({});
  const varPhotosFetchedRef = useRef(new Set());
  const [albumVisibleCount, setAlbumVisibleCount] = useState(10);
  const albumFetchedRef = useRef(new Set());
  const [showGhostLeaguesModal, setShowGhostLeaguesModal] = useState(false);
  const [beerTitle, setBeerTitle] = useState('');
  const [format, setFormat] = useState('spina50');
  const [abvTier, setAbvTier] = useState('leggera');
  const [qualityTier, setQualityTier] = useState('spina');
const [bonusSempreNoi, setBonusSempreNoi] = useState(false);
  const [bonusGocciaDOro, setBonusGocciaDOro] = useState(() => checkGocciaWindow().isOpen);
  const [bonusPioggia, setBonusPioggia] = useState(false); // Sempre spento di default: si attiva solo a mano!
  const [romeWeather, setRomeWeather] = useState({ isRaining: false, desc: 'Cielo asciutto su Roma' });
  const [capturedPhoto, setCapturedPhoto] = useState(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fallbackCameraInputRef = useRef(null);

  const [varModalBeer, setVarModalBeer] = useState(null);
  const [selectedPenaltyId, setSelectedPenaltyId] = useState('simulation');

  const showToast = (text, type = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 4500);
  };

  useEffect(() => {
    const timer = setInterval(() => {
      setClockTick(Date.now());
      if (!checkGocciaWindow().isOpen) setBonusGocciaDOro(false);
    }, 10000);
    return () => clearInterval(timer);
  }, []);

  // Controllo Meteo Live su Roma (Open-Meteo: Centro, EUR e Roma Nord)
  useEffect(() => {
    const fetchRomeRain = async () => {
      try {
        const res = await fetch(
          'https://api.open-meteo.com/v1/forecast?latitude=41.8919,41.8300,41.9400&longitude=12.5113,12.4700,12.5200&current=precipitation,rain,showers,weather_code&timezone=Europe%2FRome'
        );
        if (!res.ok) return;
        const data = await res.json();
        const stations = Array.isArray(data) ? data : [data];
        const rainCodes = [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99];

        const rainingNow = stations.some(st => {
          const cur = st?.current;
          if (!cur) return false;
          return (
            Number(cur.precipitation || 0) > 0 ||
            Number(cur.rain || 0) > 0 ||
            Number(cur.showers || 0) > 0 ||
            rainCodes.includes(Number(cur.weather_code))
          );
        });

        setRomeWeather({
          isRaining: rainingNow,
          desc: rainingNow
            ? 'Pioggia rilevata a Roma • Attiva solo se piove nel tuo quartiere e sei fuori casa!'
            : 'Meteo Roma asciutto • Bonus bloccato'
        });
        if (!rainingNow) setBonusPioggia(false);
      } catch (e) {}
    };

    fetchRomeRain();
    const weatherTimer = setInterval(fetchRomeRain, 10 * 60 * 1000);
    return () => clearInterval(weatherTimer);
  }, []);

  const [isGodMode, setIsGodMode] = useState(() => localStorage.getItem('sempre_noi_god_mode') === 'true');
  const [showGodPinModal, setShowGodPinModal] = useState(false);
  const logoTapRef = useRef({ count: 0, timer: null });

  const handleSecretLogoTap = () => {
    if (isGodMode) {
      setIsGodMode(false);
      localStorage.removeItem('sempre_noi_god_mode');
      showToast('🔒 God Mode nascosta.', 'warning');
      return;
    }
    logoTapRef.current.count += 1;
    if (logoTapRef.current.timer) clearTimeout(logoTapRef.current.timer);
    if (logoTapRef.current.count >= 5) {
      logoTapRef.current.count = 0;
      setShowGodPinModal(true);
    } else {
      logoTapRef.current.timer = setTimeout(() => {
        logoTapRef.current.count = 0;
      }, 2200);
    }
  };

  const gocciaStatus = useMemo(() => isGodMode ? { isOpen: true, isTooEarly: false } : checkGocciaWindow(), [clockTick, isGodMode]);
  const rainStatus = useMemo(() => isGodMode ? { isOpen: true, desc: 'Sbloccato (God Mode) • Attiva se piove fuori casa' } : { isOpen: romeWeather.isRaining, desc: romeWeather.desc }, [romeWeather, isGodMode]);
  const captainWindowStatus = useMemo(() => isGodMode ? { isOpen: true, reason: '' } : checkCaptainWindow(), [clockTick, isGodMode]);
  const currentWeekKey = useMemo(() => getCurrentWeekKey(), [clockTick]);
const syncVersionRef = useRef(0);
  const activeWritesRef = useRef(0);
  const isFetchingCloudRef = useRef(false);
  const isSettlingRef = useRef(false);
  const isSubmittingBeerRef = useRef(false);
  const varActionInFlightRef = useRef(new Set());
  const isBeerAlreadyJudged = (historyList, beerId) =>
    (historyList || []).some(h => h && (h.id === beerId || h.photoId === beerId || String(h.id || '').startsWith(`pen_var_${beerId}_`)));
  const [hasSyncedCloud, setHasSyncedCloud] = useState(!cleanDbUrl);

  const resolveVarPhoto = async (leagueId, beerObj) => {
    if (!beerObj) return null;
    if (beerObj.photoUrl) return beerObj.photoUrl;
    if (varPhotosMap[beerObj.id]) return varPhotosMap[beerObj.id];
    if (!cleanDbUrl || !leagueId || !beerObj.id) return null;
    try {
      const res = await fetch(`${cleanDbUrl}/varPhotos/${leagueId}/${beerObj.id}.json`);
      if (res.ok) {
        const data = await res.json();
        if (data?.photoUrl) {
          setVarPhotosMap(prev => ({ ...prev, [beerObj.id]: data.photoUrl }));
          return data.photoUrl;
        }
      }
    } catch (e) {}
    return null;
  };

  const saveVarBeerToCloud = async (leagueId, beerObj) => {
    if (!cleanDbUrl || !leagueId || !beerObj?.id) return false;
    syncVersionRef.current += 1;
    activeWritesRef.current += 1;
    try {
      const rawPhoto = beerObj.photoUrl || null;
      if (rawPhoto && !varPhotosFetchedRef.current.has(beerObj.id)) {
        let photoOk = false;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const pRes = await fetch(`${cleanDbUrl}/varPhotos/${leagueId}/${beerObj.id}.json`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: beerObj.id, photoUrl: rawPhoto })
            });
            if (pRes.ok) { photoOk = true; break; }
          } catch (e) {}
          if (attempt < 2) await new Promise(r => setTimeout(r, 700 * (attempt + 1)));
        }
        if (!photoOk) return false;
        setVarPhotosMap(prev => ({ ...prev, [beerObj.id]: rawPhoto }));
        varPhotosFetchedRef.current.add(beerObj.id);
      }

      const payload = {
        ...beerObj,
        hasPhoto: Boolean(beerObj.hasPhoto || rawPhoto),
        photoUrl: null,
        inVarCloud: true
      };
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const res = await fetch(`${cleanDbUrl}/varFeed/${leagueId}/${beerObj.id}.json`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          if (res.ok) return true;
        } catch (e) {}
        if (attempt < 2) await new Promise(r => setTimeout(r, 700 * (attempt + 1)));
      }
      return false;
    } finally {
      activeWritesRef.current = Math.max(0, activeWritesRef.current - 1);
    }
  };

  const deleteVarBeerFromCloud = async (leagueId, beerId) => {
    if (!cleanDbUrl || !leagueId || !beerId) return false;
    syncVersionRef.current += 1;
    activeWritesRef.current += 1;
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const [res] = await Promise.all([
            fetch(`${cleanDbUrl}/varFeed/${leagueId}/${beerId}.json`, { method: 'DELETE' }),
            fetch(`${cleanDbUrl}/varPhotos/${leagueId}/${beerId}.json`, { method: 'DELETE' })
          ]);
          if (res.ok) {
            varPhotosFetchedRef.current.delete(beerId);
            setVarPhotosMap(prev => {
              if (!prev[beerId]) return prev;
              const next = { ...prev };
              delete next[beerId];
              return next;
            });
            return true;
          }
        } catch (e) {}
        if (attempt < 2) await new Promise(r => setTimeout(r, 700 * (attempt + 1)));
      }
      return false;
    } finally {
      activeWritesRef.current = Math.max(0, activeWritesRef.current - 1);
    }
  };

  const pushLeagueToCloud = async (leagueObj) => {
    if (!cleanDbUrl || !leagueObj?.id) return false;
    syncVersionRef.current += 1;
    activeWritesRef.current += 1;
    try {
      const payload = {
        ...leagueObj,
        feed: (leagueObj.feed || []).filter(item => item && !item.inVarCloud)
      };
      const res = await fetch(`${cleanDbUrl}/leagues/${leagueObj.id}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      return res.ok;
    } catch (e) {
      return false;
    } finally {
      activeWritesRef.current = Math.max(0, activeWritesRef.current - 1);
    }
  };

  // Legge sempre prima i dati freschi da Firebase, applica la modifica sopra e salva (zero sovrascritture!)
  const updateLeagueSafelyOnCloud = async (leagueId, transformFn) => {
    if (!leagueId) return null;

    if (!cleanDbUrl) {
      let localRes = null;
      setLeagues(prev => prev.map(l => {
        if (l.id !== leagueId) return l;
        localRes = transformFn(l);
        return localRes || l;
      }));
      return localRes;
    }

    syncVersionRef.current += 1;
    activeWritesRef.current += 1;
    try {
      const [res, varRes] = await Promise.all([
        fetch(`${cleanDbUrl}/leagues/${leagueId}.json`),
        fetch(`${cleanDbUrl}/varFeed/${leagueId}.json`)
      ]);
      if (!res.ok || !varRes.ok) return null;

      const cloudLeague = await res.json();
      const cloudVarObj = varRes.ok ? await varRes.json() : null;
      if (!cloudLeague || !cloudLeague.id || cloudLeague.deleted) return null;

      const cloudVarItems = Object.values(cloudVarObj || {})
        .filter(item => item && item.id)
        .map(item => ({
          ...item,
          inVarCloud: true,
          approvals: item.approvals || [],
          varVotes: item.varVotes || []
        }));

      const legacyFeedItems = (cloudLeague.feed || [])
        .filter(item => item && item.id && !cloudVarItems.some(v => v.id === item.id))
        .map(item => ({
          ...item,
          approvals: item.approvals || [],
          varVotes: item.varVotes || []
        }));

      const freshLeague = {
        ...cloudLeague,
        members: cloudLeague.members || [],
        history: cloudLeague.history || [],
        sisalChallenges: cloudLeague.sisalChallenges || [],
        gazzetta: filterActiveGazzettaNews(cloudLeague.gazzetta || [], Date.now()),
        feed: [...cloudVarItems, ...legacyFeedItems].sort(
          (a, b) => Number(b.createdAtMs || 0) - Number(a.createdAtMs || 0)
        )
      };

      const updatedLeague = transformFn(freshLeague);
      if (!updatedLeague) return null;

      const payload = {
        ...updatedLeague,
        feed: (updatedLeague.feed || []).filter(item => item && !item.inVarCloud)
      };

      const putRes = await fetch(`${cleanDbUrl}/leagues/${leagueId}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!putRes.ok) return null;

      setLeagues(prev => prev.map(l => (l.id === leagueId ? updatedLeague : l)));
      return updatedLeague;
    } catch (e) {
      return null;
    } finally {
      activeWritesRef.current = Math.max(0, activeWritesRef.current - 1);
    }
  };

  const fetchAllLeaguesFromCloud = async () => {
    if (!cleanDbUrl || isFetchingCloudRef.current || activeWritesRef.current > 0) return null;
    isFetchingCloudRef.current = true;
    const versionAtStart = syncVersionRef.current;

    try {
      const [res, varRes] = await Promise.all([
        fetch(`${cleanDbUrl}/leagues.json`),
        fetch(`${cleanDbUrl}/varFeed.json`)
      ]);
      if (!res.ok || !varRes.ok) return null;
      const data = await res.json();
      const varFeedData = await varRes.json();
      if (!data) return null;

      if (syncVersionRef.current !== versionAtStart || activeWritesRef.current > 0) return null;

      const nowMs = Date.now();
      const liveWeekKey = getCurrentWeekKey();
      const rawValues = Object.values(data);
      const deletedIds = new Set(rawValues.filter(l => l && l.deleted).map(l => l.id));

      const cloudList = rawValues
        .filter(l => l && l.id && !l.deleted)
        .map(l => {
          const cloudVarItems = Object.values((varFeedData && varFeedData[l.id]) || {})
            .filter(item => item && item.id && !isBeerAlreadyJudged(l.history, item.id))
            .map(item => ({
              ...item,
              inVarCloud: true,
              approvals: item.approvals || [],
              varVotes: item.varVotes || []
            }));

          const legacyFeedItems = (l.feed || [])
            .filter(item => item && item.id && !cloudVarItems.some(v => v.id === item.id))
            .map(item => ({
              ...item,
              approvals: item.approvals || [],
              varVotes: item.varVotes || []
            }));

          const combinedFeed = [...cloudVarItems, ...legacyFeedItems].sort(
            (a, b) => Number(b.createdAtMs || 0) - Number(a.createdAtMs || 0)
          );

          return {
            ...l,
            members: l.members || [],
            history: l.history || [],
            sisalChallenges: l.sisalChallenges || [],
            gazzetta: filterActiveGazzettaNews(l.gazzetta || [], nowMs),
            feed: combinedFeed
          };
        });

      setLeagues(prev => {
        const mergedMap = new Map();
        prev.forEach(item => { if (!deletedIds.has(item.id)) mergedMap.set(item.id, item); });
        cloudList.forEach(cloudItem => {
          const localItem = mergedMap.get(cloudItem.id);
          const localChallenges = localItem?.sisalChallenges || [];
          const remoteChallenges = cloudItem.sisalChallenges || [];

          const challengeById = new Map();
          remoteChallenges.forEach(ch => { if (ch?.id) challengeById.set(ch.id, ch); });
          localChallenges.forEach(ch => {
            if (!ch?.id) return;
            const prevCh = challengeById.get(ch.id);
            const isRecentLocal = ch.createdAtMs && (Date.now() - Number(ch.createdAtMs)) < 60000;
            if (!prevCh && isRecentLocal) {
              challengeById.set(ch.id, ch);
            } else if (prevCh && (ch.completedAtMs || 0) > (prevCh.completedAtMs || 0)) {
              challengeById.set(ch.id, ch);
            }
          });

          const mergedChallenges = Array.from(challengeById.values()).sort(
            (a, b) => Number(b.createdAtMs || 0) - Number(a.createdAtMs || 0)
          );

          const mergedMembers = (cloudItem.members || []).map(cm => {
            const lm = (localItem?.members || []).find(m => m.id === cm.id);
            if (!lm) return cm;
            const useLocalSisal =
              lm.sisalWeekKey === liveWeekKey &&
              (cm.sisalWeekKey !== liveWeekKey || Number(lm.sisalWeekCount || 0) > Number(cm.sisalWeekCount || 0));
            return useLocalSisal
              ? { ...cm, sisalWeekKey: lm.sisalWeekKey, sisalWeekCount: lm.sisalWeekCount }
              : cm;
          });

          mergedMap.set(cloudItem.id, {
            ...cloudItem,
            members: mergedMembers,
            sisalChallenges: mergedChallenges
          });
        });
        return Array.from(mergedMap.values());
      });

      setActiveLeagueId(currentId => (currentId && deletedIds.has(currentId) ? null : currentId));
      setHasSyncedCloud(true);
      return cloudList;
    } catch (e) {
      return null;
    } finally {
      isFetchingCloudRef.current = false;
    }
  };

  useEffect(() => {
    if (!cleanDbUrl) return;
    fetchAllLeaguesFromCloud();
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') fetchAllLeaguesFromCloud();
    }, 10000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') fetchAllLeaguesFromCloud();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const activeLeague = leagues.find(l => l.id === activeLeagueId);
  const activeGazzettaList = useMemo(() => filterActiveGazzettaNews(activeLeague?.gazzetta || [], clockTick), [activeLeague?.gazzetta, clockTick]);
  const latestGazzettaNews = activeGazzettaList[0] || null;

  const hasUnreadGazzetta = Boolean(
    activeLeague && latestGazzettaNews && readNewsByLeague[activeLeague.id] !== latestGazzettaNews.id
  );

  const handleOpenGazzetta = () => {
    setShowGazzettaModal(true);
    setBreakingNewsAlert(null);
    if (activeLeague && latestGazzettaNews) {
      const updatedMap = { ...readNewsByLeague, [activeLeague.id]: latestGazzettaNews.id };
      setReadNewsByLeague(updatedMap);
      localStorage.setItem('sempre_noi_read_gazzetta_map', JSON.stringify(updatedMap));
    }
  };

  useEffect(() => {
    if (showGazzettaModal && activeLeague && latestGazzettaNews) {
      if (readNewsByLeague[activeLeague.id] !== latestGazzettaNews.id) {
        const updatedMap = { ...readNewsByLeague, [activeLeague.id]: latestGazzettaNews.id };
        setReadNewsByLeague(updatedMap);
        localStorage.setItem('sempre_noi_read_gazzetta_map', JSON.stringify(updatedMap));
      }
    }
  }, [showGazzettaModal, activeLeague?.id, latestGazzettaNews?.id]);

  useEffect(() => {
    if (!activeLeague || !hasSyncedCloud || isSettlingRef.current || activeWritesRef.current > 0 || isFetchingCloudRef.current) return;
    const { changed } = settleExpiredCaptainsInLeague(activeLeague, clockTick);
    if (!changed) return;

    isSettlingRef.current = true;
    const targetLeagueId = activeLeague.id;
    let settledEvents = [];
    let removedVarBeers = [];
    let modifiedVarBeers = [];

    updateLeagueSafelyOnCloud(targetLeagueId, (freshLeague) => {
      const freshCheck = settleExpiredCaptainsInLeague(freshLeague, Date.now());
      if (!freshCheck.changed) return null;
      settledEvents = freshCheck.events || [];
      removedVarBeers = (freshLeague.feed || []).filter(
        oldB => !(freshCheck.updatedLeague.feed || []).some(newB => newB.id === oldB.id)
      );
      modifiedVarBeers = (freshCheck.updatedLeague.feed || []).filter(newB => {
        const oldB = (freshLeague.feed || []).find(b => b.id === newB.id);
        return newB.inVarCloud && oldB && (oldB.participants?.length || 0) !== (newB.participants?.length || 0);
      });
      return freshCheck.updatedLeague;
    }).then((savedLeague) => {
      if (!savedLeague) return;
      removedVarBeers.forEach(b => { if (b.inVarCloud) deleteVarBeerFromCloud(targetLeagueId, b.id); });
      modifiedVarBeers.forEach(b => saveVarBeerToCloud(targetLeagueId, b));
      if (settledEvents.length > 0) {
        const ev = settledEvents[0];
        if (ev.type === 'success') {
          showToast(`👑 4 ore Concluse! ${ev.playerName} ha completato le 4/4 birre da Capitano: +${ev.pts} pt accreditati!`, 'success');
        } else {
          showToast(`🚨 4 ore Scadute! ${ev.playerName} si è fermato a ${ev.confirmedCount}/4 birre da Capitano: 0 punti per le birre e MALUS di -20 pt!`, 'danger');
        }
      }
    }).finally(() => {
      isSettlingRef.current = false;
    });
  }, [clockTick, activeLeague, hasSyncedCloud]);

 useEffect(() => { safeSetStorage('sempre_noi_accounts_db', accounts); }, [accounts]);
  useEffect(() => {
    if (currentUser) safeSetStorage('sempre_noi_active_user', currentUser);
    else { try { localStorage.removeItem('sempre_noi_active_user'); } catch (e) {} }
  }, [currentUser]);
  useEffect(() => { safeSetStorageLeagues(leagues); }, [leagues]);
  useEffect(() => {
    if (!activeLeague || !latestGazzettaNews) return;
    const storageKey = `sempre_noi_seen_news_${activeLeague.id}`;
    const lastSeenId = localStorage.getItem(storageKey);

    if (latestGazzettaNews.id !== lastSeenId) {
      localStorage.setItem(storageKey, latestGazzettaNews.id);
      setBreakingNewsAlert(latestGazzettaNews);
      const timer = setTimeout(() => setBreakingNewsAlert(null), 7000);
      return () => clearTimeout(timer);
    }
  }, [activeLeague?.id, latestGazzettaNews?.id]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const inviteCode = params.get('join');
    const inviteName = params.get('name');
    const inviteHost = params.get('host');

    if (inviteCode) {
      const pendingData = {
        code: inviteCode.trim().toUpperCase(),
        name: inviteName ? decodeURIComponent(inviteName) : `Lega ${inviteCode.toUpperCase()}`,
        host: inviteHost ? decodeURIComponent(inviteHost) : 'Amico'
      };
      localStorage.setItem('sempre_noi_pending_invite', JSON.stringify(pendingData));
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    const savedInvite = localStorage.getItem('sempre_noi_pending_invite');
    if (savedInvite) {
      try {
        const { code, name, host } = JSON.parse(savedInvite);
        localStorage.removeItem('sempre_noi_pending_invite');
        joinOrCreateSharedLeague(code, name, host);
      } catch (e) {
        localStorage.removeItem('sempre_noi_pending_invite');
      }
    }
  }, [currentUser]);

  useEffect(() => {
    if (activeTab !== 'stappa' && streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
      setIsCameraOpen(false);
    }
  }, [activeTab]);

  const handleConfirmDeleteLeague = async () => {
    if (!leagueToDelete) return;
    const targetId = leagueToDelete.id;
    const targetName = leagueToDelete.name;

    setLeagues(prev => prev.filter(l => l.id !== targetId));
    if (activeLeagueId === targetId) setActiveLeagueId(null);
    setLeagueToDelete(null);

  if (cleanDbUrl) {
      try {
        await Promise.all([
          fetch(`${cleanDbUrl}/leagues/${targetId}.json`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: targetId, deleted: true })
          }),
          fetch(`${cleanDbUrl}/varFeed/${targetId}.json`, { method: 'DELETE' }),
          fetch(`${cleanDbUrl}/albums/${targetId}.json`, { method: 'DELETE' }),
          fetch(`${cleanDbUrl}/varPhotos/${targetId}.json`, { method: 'DELETE' })
        ]);
      } catch (e) {}
    }
    showToast(`🗑️ Lega "${targetName}" eliminata definitivamente.`, 'warning');
  };

  const joinOrCreateSharedLeague = async (rawCode, optionalName = '', optionalHost = '') => {
    const cleanCode = rawCode.trim().toUpperCase();
    if (!cleanCode) return showToast('Inserisci un codice lega valido!', 'danger');

    const newMemberObj = {
      id: currentUser.id,
      name: currentUser.username,
      glassType: currentUser.glassType || 'weiss',
      points: 0,
      weekendPts: 0,
      beers: 0,
      liters: 0,
      yellowCards: 0,
      redCards: 0,
      captainActive: false,
      captainBeers: 0,
      captainBeersSubmitted: 0,
      captainVaultPoints: 0,
      captainVaultLiters: 0,
      captainExpiresAtMs: null,
      captainWeekUsed: null,
      rumenoUntil: null,
      lastDrinkAtMs: null,
      dailyDate: '',
      dailyCount: 0
    };

    let targetLeague = null;
    if (cleanDbUrl) {
      try {
        const res = await fetch(`${cleanDbUrl}/leagues/${cleanCode}.json`);
        if (res.ok) {
          const cloudLeague = await res.json();
          if (cloudLeague && cloudLeague.id && !cloudLeague.deleted) {
            targetLeague = {
              ...cloudLeague,
              members: cloudLeague.members || [],
              history: cloudLeague.history || [],
              gazzetta: filterActiveGazzettaNews(cloudLeague.gazzetta || [], Date.now()),
              feed: (cloudLeague.feed || []).map(item => ({
                ...item,
                approvals: item.approvals || [],
                varVotes: item.varVotes || []
              }))
            };
          }
        }
      } catch (e) {}
    }

    if (!targetLeague) {
      targetLeague = leagues.find(l => l.id.toUpperCase() === cleanCode);
    }

    if (targetLeague) {
      const updated = await updateLeagueSafelyOnCloud(targetLeague.id, (freshLeague) => {
        const isAlready = (freshLeague.members || []).some(m => m.id === currentUser.id);
        return isAlready ? freshLeague : { ...freshLeague, members: [...(freshLeague.members || []), newMemberObj] };
      }) || targetLeague;
      setLeagues(prev => prev.some(l => l.id.toUpperCase() === cleanCode)
        ? prev.map(l => l.id.toUpperCase() === cleanCode ? updated : l)
        : [updated, ...prev]
      );
      setActiveLeagueId(updated.id);
      setShowJoinLeagueModal(false);
      showToast(`🎉 Sei entrato nella lega "${updated.name}"!`, 'success');
    } else {
      const title = optionalName.trim() || joinLeagueCustomName.trim() || `Lega Sempre Noi (${cleanCode})`;
      const hostMember = optionalHost && optionalHost !== currentUser.username
        ? [{
            id: 'usr_' + optionalHost.toLowerCase().replace(/\s+/g, '_'),
            name: optionalHost,
            glassType: 'lager',
            points: 0, weekendPts: 0, beers: 0, liters: 0, yellowCards: 0, redCards: 0,
            captainActive: false, captainBeers: 0, captainBeersSubmitted: 0, captainVaultPoints: 0, captainVaultLiters: 0,
            captainExpiresAtMs: null, captainWeekUsed: null, rumenoUntil: null, lastDrinkAtMs: null, dailyDate: '', dailyCount: 0
          }]
        : [];
      const synced = {
        id: cleanCode,
        name: title,
        adminId: currentUser.id,
        members: [...hostMember, newMemberObj],
        history: [],
        gazzetta: [],
        feed: []
      };
      setLeagues(prev => [synced, ...prev]);
      await pushLeagueToCloud(synced);
      setActiveLeagueId(cleanCode);
      setShowJoinLeagueModal(false);
      showToast(`🍻 Sei entrato nella lega "${title}"!`, 'success');
    }
  };

  const handleAuthSubmit = (e) => {
    e.preventDefault();
    const cleanUser = authUsername.trim();
    const cleanPass = authPassword.trim();
    if (!cleanUser || !cleanPass) return showToast('Inserisci username e password!', 'danger');

    const userId = 'usr_' + cleanUser.toLowerCase().replace(/\s+/g, '_');
    const existing = accounts.find(a => a.username.toLowerCase() === cleanUser.toLowerCase());

    if (authMode === 'register') {
      if (existing) return showToast('Username già esistente! Fai Accedi.', 'warning');
      const newAcc = { id: userId, username: cleanUser, password: cleanPass, glassType: 'weiss' };
      setAccounts([...accounts, newAcc]);
      setCurrentUser(newAcc);
      if (rememberMe) localStorage.setItem('sempre_noi_remembered_creds', JSON.stringify({ username: cleanUser, password: cleanPass }));
      showToast(`Account creato! Benvenuto ${cleanUser} 🍺`, 'success');
    } else {
      if (existing && existing.password !== cleanPass) return showToast('Password errata!', 'danger');
      const logged = existing || { id: userId, username: cleanUser, password: cleanPass, glassType: 'weiss' };
      if (!existing) setAccounts([...accounts, logged]);
      setCurrentUser(logged);
      if (rememberMe) localStorage.setItem('sempre_noi_remembered_creds', JSON.stringify({ username: cleanUser, password: cleanPass }));
      showToast(`Bentornato ${logged.username}!`, 'success');
    }
  };
// --- STATI E FUNZIONI PER CAMBIO NOME E BOLLETTINO MEDICO GIOCATORE ---
  const [showEditNameModal, setShowEditNameModal] = useState(false);
  const [editNicknameValue, setEditNicknameValue] = useState('');
const [inspectedMemberId, setInspectedMemberId] = useState(null);
  const [albumMember, setAlbumMember] = useState(null);
  const [albumFilterMode, setAlbumFilterMode] = useState('player'); // 'player' | 'all'
  const [zoomedMemory, setZoomedMemory] = useState(null);
// Scarica ogni foto della Sala VAR UNA SOLA VOLTA e solo quando apri la scheda Sala VAR
  useEffect(() => {
    if (activeTab !== 'var' || !activeLeague || !cleanDbUrl) return;
    const feed = activeLeague.feed || [];
    const missing = feed.filter(
      item => item && item.id && !item.photoUrl && item.hasPhoto && !varPhotosMap[item.id] && !varPhotosFetchedRef.current.has(item.id)
    );
    if (missing.length === 0) return;

    missing.forEach(item => {
      varPhotosFetchedRef.current.add(item.id);
      fetch(`${cleanDbUrl}/varPhotos/${activeLeague.id}/${item.id}.json`)
        .then(res => (res.ok ? res.json() : null))
        .then(data => {
          if (data?.photoUrl) {
            setVarPhotosMap(prev => ({ ...prev, [item.id]: data.photoUrl }));
          }
        })
        .catch(() => {
          varPhotosFetchedRef.current.delete(item.id);
        });
    });
  }, [activeTab, activeLeague?.id, activeLeague?.feed]);

  // Scarica le foto dell'Album 10 alla volta e SOLO per la persona aperta (0 MB se già viste)
  useEffect(() => {
    if (!albumMember || !activeLeague || !cleanDbUrl) return;
    const allWithPhotos = (activeLeague.history || []).filter(
      h => h && (h.hasPhoto || h.photoUrl || albumPhotosMap[h.photoId || h.id])
    );
    const filteredMemories = albumFilterMode === 'player'
      ? allWithPhotos.filter(h => h.playerId === albumMember.id || h.playerName?.toLowerCase() === albumMember.name?.toLowerCase())
      : allWithPhotos.filter((h, idx, arr) => arr.findIndex(x => (x.photoId || x.id) === (h.photoId || h.id)) === idx);

    const visibleSlice = filteredMemories.slice(0, albumVisibleCount);
    const missingIds = Array.from(
      new Set(
        visibleSlice
          .map(m => m.photoId || m.id)
          .filter(pid => pid && !albumPhotosMap[pid] && !albumFetchedRef.current.has(pid))
      )
    );
    if (missingIds.length === 0) return;

    missingIds.forEach(pid => albumFetchedRef.current.add(pid));
    setIsLoadingAlbum(true);

    Promise.all(
      missingIds.map(async (pid) => {
        try {
          const res = await fetch(`${cleanDbUrl}/albums/${activeLeague.id}/${pid}.json`);
          if (!res.ok) return [pid, null];
          const obj = await res.json();
          return [pid, obj?.photoUrl || null];
        } catch (e) {
          albumFetchedRef.current.delete(pid);
          return [pid, null];
        }
      })
    ).then(entries => {
      const batch = {};
      entries.forEach(([pid, url]) => { if (url) batch[pid] = url; });
      if (Object.keys(batch).length > 0) {
        setAlbumPhotosMap(prev => ({ ...prev, ...batch }));
      }
      setIsLoadingAlbum(false);
    });
  }, [albumMember?.id, albumFilterMode, albumVisibleCount, activeLeague?.id, activeLeague?.history]);
  const inspectedMember = useMemo(() => {
    if (!inspectedMemberId || !activeLeague) return null;
    return (activeLeague.members || []).find(m => m.id === inspectedMemberId) || null;
  }, [inspectedMemberId, activeLeague]);

  const handleOpenEditName = () => {
    setEditNicknameValue(currentUser?.username || '');
    setShowEditNameModal(true);
  };

const handleUpdateUsername = async (e) => {
    e.preventDefault();
    const cleanNewName = editNicknameValue.trim();
    if (!cleanNewName) return showToast('Inserisci un soprannome valido!', 'danger');
    if (cleanNewName.length > 22) return showToast('Massimo 22 caratteri!', 'warning');

    const updatedUser = { ...currentUser, username: cleanNewName };
    setCurrentUser(updatedUser);
    setAccounts(prev => prev.map(a => a.id === currentUser.id ? updatedUser : a));
    localStorage.setItem('sempre_noi_remembered_creds', JSON.stringify({
      username: cleanNewName,
      password: currentUser.password || ''
    }));

    const memberLeagueIds = leagues
      .filter(l => (l.members || []).some(m => m.id === currentUser.id))
      .map(l => l.id);

    await Promise.all(
      memberLeagueIds.map(lId =>
        updateLeagueSafelyOnCloud(lId, (freshLeague) => ({
          ...freshLeague,
          members: (freshLeague.members || []).map(m => m.id === currentUser.id ? { ...m, name: cleanNewName } : m),
          feed: (freshLeague.feed || []).map(item => item.playerId === currentUser.id ? { ...item, playerName: cleanNewName } : item),
          history: (freshLeague.history || []).map(h => h.playerId === currentUser.id ? { ...h, playerName: cleanNewName } : h)
        }))
      )
    );

    setShowEditNameModal(false);
    showToast(`✏️ Soprannome aggiornato in "${cleanNewName}"!`, 'success');
  };

  const handleGodEditMember = (memberId, action) => {
    if (!activeLeagueId) return;
    updateLeagueSafelyOnCloud(activeLeagueId, (freshLeague) => ({
      ...freshLeague,
      members: (freshLeague.members || []).map(m => {
        if (m.id !== memberId) return m;
        const nextPts = action.pointsDelta ? Number((m.points + action.pointsDelta).toFixed(1)) : m.points;
        const nextCaps = action.goldCapsDelta ? Math.max(0, (m.goldCaps || 0) + action.goldCapsDelta) : (m.goldCaps || 0);
        const nextBeers = action.beersDelta ? Math.max(0, (m.beers || 0) + action.beersDelta) : (m.beers || 0);
        const baseLiters = m.liters ?? ((m.beers || 0) * 0.5);
        const nextLiters = action.litersDelta ? Math.max(0, Number((baseLiters + action.litersDelta).toFixed(2))) : baseLiters;
        const hasCanNow = Boolean(m.rumenoUntil && Number(m.rumenoUntil) > Date.now());
        const nextRumeno = action.toggleCan ? (hasCanNow ? null : Date.now() + 24 * 3600000) : m.rumenoUntil;
        const hasStreakOverride = typeof action.setStreak === 'number';

        return {
          ...m,
          points: nextPts,
          goldCaps: nextCaps,
          beers: nextBeers,
          liters: nextLiters,
          rumenoUntil: nextRumeno,
          dailyCount: hasStreakOverride ? action.setStreak : (m.dailyCount || 0),
          lastDrinkAtMs: hasStreakOverride ? (action.setStreak > 0 ? Date.now() : null) : m.lastDrinkAtMs,
          yellowCards: action.resetCards ? 0 : (m.yellowCards || 0),
          simulations: action.resetCards ? 0 : (m.simulations || 0),
          redCards: action.resetCards ? 0 : (m.redCards || 0)
        };
      })
    }));
  };

  const handleToggleChioscoItem = async (itemObj) => {
    if (!activeLeagueId || !currentUser) return;
    let wasRemoved = false;
    const saved = await updateLeagueSafelyOnCloud(activeLeagueId, (freshLeague) => ({
      ...freshLeague,
      members: (freshLeague.members || []).map(m => {
        if (m.id !== currentUser.id) return m;
        const currentOwned = m.ownedItems || [];
        const exists = currentOwned.some(x => (typeof x === 'string' ? x === itemObj.id : x?.id === itemObj.id));
        wasRemoved = exists;
        const nextOwned = exists
          ? currentOwned.filter(x => (typeof x === 'string' ? x !== itemObj.id : x?.id !== itemObj.id))
          : [...currentOwned, { id: itemObj.id, name: itemObj.name, rarity: itemObj.rarity }];
        return { ...m, ownedItems: nextOwned };
      })
    }));
    if (saved) {
      showToast(
        wasRemoved ? `🗑️ "${itemObj.name}" rimosso dai tuoi averi` : `⚡ "${itemObj.name}" aggiunto gratis ai tuoi averi!`,
        'success'
      );
    }
  };

  // --- GESTIONE SFIDE MINIGIOCHI SISAL (MAX 2 A SETTIMANA • POSTA: 1 BIRRA OFFERTA) ---
  const SISAL_MAX_WEEKLY_CHALLENGES = 2;

  const getSisalWeeklyCount = (member, weekKey = currentWeekKey) => {
    if (!member) return 0;
    if (member.sisalWeekKey !== weekKey) return 0;
    return Number(member.sisalWeekCount || 0);
  };

  const resolveSisalOutcome = (challenge, challengerScore, opponentScore) => {
    if (challengerScore === null || challengerScore === undefined || opponentScore === null || opponentScore === undefined) {
      return null;
    }

    const cNum = Number(challengerScore);
    const oNum = Number(opponentScore);
    const isSpeedGame = challenge.gameType === 'boccale';

    if (cNum === oNum) {
      return { winnerId: null, loserId: null, isDraw: true, beersStake: 1 };
    }

    const challengerWins = isSpeedGame ? cNum < oNum : cNum > oNum;
    const winnerId = challengerWins ? challenge.challengerId : challenge.opponentId;
    const loserId = challengerWins ? challenge.opponentId : challenge.challengerId;

    const isRareDoubleBeer =
      challenge.gameType === 'slot_dima' &&
      Boolean(challenge.challengerSlotResult?.isRareExtreme || challenge.opponentSlotResult?.isRareExtreme);

    return {
      winnerId,
      loserId,
      isDraw: false,
      beersStake: isRareDoubleBeer ? 2 : 1
    };
  };

  const handleCreateSisalChallenge = ({ opponentId, gameType }) => {
    if (!activeLeagueId || !currentUser || !myMemberProfile) return null;
    const weekKeyNow = getCurrentWeekKey();
    const usedThisWeek = getSisalWeeklyCount(myMemberProfile, weekKeyNow);
    if (usedThisWeek >= SISAL_MAX_WEEKLY_CHALLENGES && !isGodMode) {
      showToast('🔒 Hai già usato le 2 sfide SISAL disponibili questa settimana!', 'warning');
      return null;
    }

    const targetOpponent = (activeLeague.members || []).find(m => m.id === opponentId);
    if (!targetOpponent || targetOpponent.id === currentUser.id) {
      showToast('⚠️ Scegli un avversario valido della lega!', 'warning');
      return null;
    }

    const nowMs = Date.now();
    const challengeId = 'sisal_' + nowMs + '_' + Math.random().toString(36).slice(2, 5);
    const newChallenge = {
      id: challengeId,
      leagueId: activeLeagueId,
      weekKey: weekKeyNow,
      gameType,
      challengerId: currentUser.id,
      challengerName: currentUser.username,
      opponentId: targetOpponent.id,
      opponentName: targetOpponent.name,
      challengerScore: null,
      opponentScore: null,
      challengerSlotResult: null,
      opponentSlotResult: null,
      status: 'pending_opponent',
      outcome: null,
      createdAtMs: nowMs,
      expiresAtMs: nowMs + 48 * 60 * 60 * 1000
    };

    const applyCreate = (lg) => {
      if ((lg.sisalChallenges || []).some(c => c.id === challengeId)) return lg;
      return {
        ...lg,
        sisalChallenges: [newChallenge, ...(lg.sisalChallenges || [])],
        members: (lg.members || []).map(m => {
          if (m.id !== currentUser.id) return m;
          const prevCnt = getSisalWeeklyCount(m, weekKeyNow);
          return {
            ...m,
            sisalWeekKey: weekKeyNow,
            sisalWeekCount: prevCnt + 1
          };
        })
      };
    };

    setLeagues(prev => prev.map(l => (l.id === activeLeagueId ? applyCreate(l) : l)));
    updateLeagueSafelyOnCloud(activeLeagueId, applyCreate);
    showToast(`🎲 Sfida SISAL inviata a ${targetOpponent.name}! Completa il tuo turno.`, 'success');
    return challengeId;
  };

  const handleSubmitSisalScore = async ({ challengeId, role, scoreValue, slotDetails = null }) => {
    if (!activeLeagueId || !challengeId) return;

    const nowMs = Date.now();
    let finalToastText = '⏳ Turno salvato! In attesa della risposta dell\'avversario.';
    let finalToastType = 'success';

    const saved = await updateLeagueSafelyOnCloud(activeLeagueId, (freshLeague) => {
      let nextGazzetta = [...(freshLeague.gazzetta || [])];

      const updatedChallenges = (freshLeague.sisalChallenges || []).map(ch => {
        if (ch.id !== challengeId) return ch;

        const numericScore = Number(scoreValue);
        const nextCh = {
          ...ch,
          challengerScore: role === 'challenger' ? numericScore : ch.challengerScore,
          opponentScore: role === 'opponent' ? numericScore : ch.opponentScore,
          challengerSlotResult: role === 'challenger' && slotDetails ? slotDetails : ch.challengerSlotResult,
          opponentSlotResult: role === 'opponent' && slotDetails ? slotDetails : ch.opponentSlotResult
        };

        const bothPlayed =
          nextCh.challengerScore !== null &&
          nextCh.challengerScore !== undefined &&
          !Number.isNaN(Number(nextCh.challengerScore)) &&
          nextCh.opponentScore !== null &&
          nextCh.opponentScore !== undefined &&
          !Number.isNaN(Number(nextCh.opponentScore));

        if (!bothPlayed) {
          return {
            ...nextCh,
            status: 'pending_opponent',
            outcome: null
          };
        }

        const res = resolveSisalOutcome(nextCh, nextCh.challengerScore, nextCh.opponentScore);
        if (!res) return nextCh;

        const winnerName = res.winnerId === nextCh.challengerId ? nextCh.challengerName : nextCh.opponentName;
        const loserName = res.loserId === nextCh.challengerId ? nextCh.challengerName : nextCh.opponentName;
        const gameLabel = nextCh.gameType === 'boccale' ? 'Svuota il Boccale' : nextCh.gameType === 'corsa_luppolo' ? 'Corsa del Luppolo' : nextCh.gameType === 'spillatura' ? 'Spillatura Perfetta' : 'Slot di Dima';
        if (!res.isDraw && winnerName && loserName) {
          const beersTxt = res.beersStake === 2 ? '2 BIRRE' : 'UNA BIRRA';
          nextGazzetta = filterActiveGazzettaNews([{
            id: `news_sisal_${ch.id}_${nowMs}`,
            category: `VERDETTO SISAL: ${winnerName.toUpperCase()} TRIONFA!`,
            icon: '🍻',
            badgeColor: 'bg-amber-400 text-slate-950',
            text: `Nella sfida "${gameLabel}", ${winnerName} batte ${loserName}: ${loserName} deve offrire ${beersTxt} a ${winnerName}!`,
            timestamp: new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }),
            dateLabel: new Date().toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' }),
            createdAtMs: nowMs
          }, ...nextGazzetta], nowMs);

          finalToastText = `🏆 Sfida chiusa! ${loserName} deve offrire ${beersTxt} a ${winnerName}!`;
        } else {
          finalToastText = '🤝 Pareggio perfetto al SISAL! Nessuna birra offerta.';
          finalToastType = 'warning';
        }

        return {
          ...nextCh,
          status: 'completed',
          completedAtMs: nowMs,
          outcome: {
            ...res,
            winnerName,
            loserName
          }
        };
      });

      return {
        ...freshLeague,
        sisalChallenges: updatedChallenges,
        gazzetta: nextGazzetta
      };
    });

    if (saved) {
      showToast(finalToastText, finalToastType);
    } else {
      showToast('⚠️ Connessione debole: punteggio SISAL non salvato, riprova!', 'danger');
    }
  };

  const handleDeclineSisalChallenge = async (challengeId) => {
    if (!activeLeagueId || !challengeId) return;

    const nowMs = Date.now();
    let loserLabel = '';
    let winnerLabel = '';

    const saved = await updateLeagueSafelyOnCloud(activeLeagueId, (freshLeague) => {
      const updatedChallenges = (freshLeague.sisalChallenges || []).map(ch => {
        if (ch.id !== challengeId) return ch;
        loserLabel = ch.opponentName;
        winnerLabel = ch.challengerName;
        return {
          ...ch,
          status: 'declined',
          completedAtMs: nowMs,
          outcome: {
            winnerId: ch.challengerId,
            loserId: ch.opponentId,
            winnerName: ch.challengerName,
            loserName: ch.opponentName,
            isDraw: false,
            beersStake: 1,
            byRefusal: true
          }
        };
      });

      const nextGazzetta = loserLabel && winnerLabel
        ? filterActiveGazzettaNews([{
            id: `news_sisal_refusal_${challengeId}_${nowMs}`,
            category: `SFIDA RIFIUTATA AL SISAL: ${loserLabel.toUpperCase()} PAGA!`,
            icon: '🏳️',
            badgeColor: 'bg-red-600 text-white',
            text: `${loserLabel} rifiuta la sfida SISAL lanciata da ${winnerLabel} e perde per rinuncia: dovrà offrire una birra a ${winnerLabel}!`,
            timestamp: new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }),
            dateLabel: new Date().toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' }),
            createdAtMs: nowMs
          }, ...(freshLeague.gazzetta || [])], nowMs)
        : (freshLeague.gazzetta || []);

      return {
        ...freshLeague,
        sisalChallenges: updatedChallenges,
        gazzetta: nextGazzetta
      };
    });

    if (saved) {
      showToast(`🏳️ Hai rifiutato la sfida: devi offrire una birra a ${winnerLabel || 'chi ti ha sfidato'}!`, 'danger');
    }
  };

  // Scarica le foto dall'archivio Cloud separato (/albums) SOLO quando si apre l'Album
  // e sposta in automatico eventuali vecchie foto pesanti fuori dalla classifica!
  const handleOpenAlbum = async (targetMember) => {
    setAlbumVisibleCount(10);
    setAlbumMember(targetMember);
    setAlbumFilterMode('player');
    if (!activeLeague) return;

    const localMap = {};
    let needsHistoryCleanup = false;
    (activeLeague.history || []).forEach(h => {
      if (h && h.photoUrl && String(h.photoUrl).startsWith('data:image')) {
        localMap[h.id] = h.photoUrl;
        needsHistoryCleanup = true;
        savePhotoToCloudAlbum(activeLeague.id, h.id, h.photoUrl);
      }
    });

    if (Object.keys(localMap).length > 0) {
      setAlbumPhotosMap(prev => ({ ...prev, ...localMap }));
    }

    if (needsHistoryCleanup) {
      updateLeagueSafelyOnCloud(activeLeague.id, (freshLeague) => ({
        ...freshLeague,
        history: (freshLeague.history || []).map(h =>
          h && h.photoUrl && String(h.photoUrl).startsWith('data:image')
            ? { ...h, hasPhoto: true, photoUrl: null }
            : h
        )
      }));
    }
  };

  const handleGodForceVar = async (beerItem, mode) => {
    if (!beerItem || !activeLeagueId) return;
    const nowMs = Date.now();
    let outcome = null;

    const saved = await updateLeagueSafelyOnCloud(activeLeagueId, (freshLeague) => {
      const freshTarget = (freshLeague.feed || []).find(item => item.id === beerItem.id);
      if (!freshTarget) return null;

      const participants = (freshTarget.participants && freshTarget.participants.length > 0)
        ? freshTarget.participants
        : [{
            id: freshTarget.playerId,
            name: freshTarget.playerName,
            glassType: freshTarget.glassType || 'weiss',
            points: freshTarget.points,
            isCaptainBeer: Boolean(freshTarget.isCaptainBeer),
            captainSlot: freshTarget.captainSlot || null
          }];
      const participantMap = new Map(participants.map(p => [p.id, p]));
      const updatedFeed = (freshLeague.feed || []).filter(item => item.id !== freshTarget.id);
      const drinkL = Number(freshTarget.liters || 0.5);
      const missionBonusByPlayer = {};
      const missionNewsList = [];
      let missionUnlockedSummary = null;

      const updatedMembers = (freshLeague.members || []).map(m => {
        const part = participantMap.get(m.id);
        if (!part) return m;
        const pPts = Number(part.points ?? freshTarget.points);

        if (mode === 'approve') {
          const { updatedMission, bonusAwarded, completedDef } = applyMissionVarDecision(m, freshTarget.id, 'approve', nowMs);
          missionBonusByPlayer[m.id] = bonusAwarded;

          if (completedDef) {
            missionUnlockedSummary = { playerName: m.name, title: completedDef.title, badge: completedDef.badgeLabel };
            missionNewsList.push({
              id: `news_mission_ok_${m.id}_${nowMs}`,
              category: `IMPRESA SLOT: ${completedDef.title.toUpperCase()}!`,
              icon: '🎰',
              badgeColor: 'bg-amber-400 text-slate-950',
              text: `${m.name} completa la missione "${completedDef.title}" e incassa ${completedDef.badgeLabel}!`,
              timestamp: new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }),
              dateLabel: new Date().toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' }),
              createdAtMs: nowMs
            });
          }

          if (part.isCaptainBeer && m.captainActive) {
            return {
              ...m,
              points: Number((m.points + bonusAwarded).toFixed(1)),
              weekendPts: Number(((m.weekendPts || 0) + bonusAwarded).toFixed(1)),
              captainBeers: (m.captainBeers || 0) + 1,
              captainVaultPoints: Number(((m.captainVaultPoints || 0) + pPts).toFixed(1)),
              captainVaultLiters: Number(((m.captainVaultLiters || 0) + drinkL).toFixed(2)),
              activeMission: updatedMission,
              rumenoUntil: freshTarget.isRumeno ? (nowMs + 24 * 3600000) : m.rumenoUntil
            };
          }
          return {
            ...m,
            points: Number((m.points + pPts + bonusAwarded).toFixed(1)),
            weekendPts: Number(((m.weekendPts || 0) + pPts + bonusAwarded).toFixed(1)),
            beers: (m.beers || 0) + 1,
            liters: Number(((m.liters ?? ((m.beers || 0) * 0.5)) + drinkL).toFixed(2)),
            activeMission: updatedMission,
            rumenoUntil: freshTarget.isRumeno ? (nowMs + 24 * 3600000) : m.rumenoUntil
          };
        } else {
          const curStreak = getActiveSessionStreak(m, nowMs);
          const { updatedMission } = applyMissionVarDecision(m, freshTarget.id, 'remove', nowMs);
          return {
            ...m,
            dailyCount: Math.max(0, curStreak - 1),
            rumenoUntil: freshTarget.isRumeno ? null : m.rumenoUntil,
            activeMission: updatedMission,
            captainBeersSubmitted: part.isCaptainBeer ? Math.max(0, (m.captainBeersSubmitted || 1) - 1) : m.captainBeersSubmitted
          };
        }
      });

      const drinkDate = new Date(freshTarget.createdAtMs || nowMs);
      const newMemories = mode === 'approve'
        ? participants.map((part, idx) => ({
            id: idx === 0 ? freshTarget.id : `${freshTarget.id}_${part.id}`,
            photoId: freshTarget.id,
            playerId: part.id,
            playerName: part.name,
            glassType: part.glassType || freshTarget.glassType || 'weiss',
            beerName: freshTarget.beerName || 'Birra Fresca',
            formatLabel: freshTarget.formatLabel || '',
            abvLabel: freshTarget.abvLabel || '',
            styleLabel: freshTarget.styleLabel || '',
            hasPhoto: Boolean(freshTarget.hasPhoto || freshTarget.photoUrl),
            photoUrl: null,
            isCaptainBeer: Boolean(part.isCaptainBeer),
            points: Number((Number(part.points ?? freshTarget.points) + Number(missionBonusByPlayer[part.id] || 0)).toFixed(1)),
            liters: drinkL,
            timestampMs: freshTarget.createdAtMs || nowMs,
            dateStr: drinkDate.toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: 'numeric' }),
            timeStr: freshTarget.timestamp || drinkDate.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })
          }))
        : [];

      const updatedHistory = newMemories.length > 0 ? [...newMemories, ...(freshLeague.history || [])] : (freshLeague.history || []);
      const updatedGazzetta = filterActiveGazzettaNews([...missionNewsList, ...(freshLeague.gazzetta || [])], nowMs);
      const draft = { ...freshLeague, feed: updatedFeed, members: updatedMembers, history: updatedHistory, gazzetta: updatedGazzetta };
      const { updatedLeague: finalL } = settleExpiredCaptainsInLeague(draft, nowMs);

      const extraRemovedBeers = updatedFeed.filter(
        oldB => !(finalL.feed || []).some(newB => newB.id === oldB.id)
      );
      const extraModifiedBeers = (finalL.feed || []).filter(newB => {
        const oldB = updatedFeed.find(b => b.id === newB.id);
        return newB.inVarCloud && oldB && (oldB.participants?.length || 0) !== (newB.participants?.length || 0);
      });

      outcome = { freshTarget, participants, missionUnlockedSummary, extraRemovedBeers, extraModifiedBeers };
      return finalL;
    });

    if (!saved || !outcome) return;

    const { freshTarget, participants, missionUnlockedSummary, extraRemovedBeers, extraModifiedBeers } = outcome;
    if (mode === 'approve') {
        const photoToArchive = await resolveVarPhoto(activeLeagueId, freshTarget);
        if (photoToArchive) {
          const polaroid = await savePhotoToCloudAlbum(activeLeagueId, freshTarget.id, photoToArchive);
          setAlbumPhotosMap(prev => ({ ...prev, [freshTarget.id]: polaroid }));
        }
      }
      if (freshTarget.inVarCloud) await deleteVarBeerFromCloud(activeLeagueId, freshTarget.id);
      extraRemovedBeers.forEach(b => { if (b.inVarCloud) deleteVarBeerFromCloud(activeLeagueId, b.id); });
      extraModifiedBeers.forEach(b => saveVarBeerToCloud(activeLeagueId, b));

    showToast(
      mode === 'approve'
        ? (missionUnlockedSummary
            ? `⚡ Birra approvata e Missione "${missionUnlockedSummary.title}" sbloccata (${missionUnlockedSummary.badge})!`
            : `⚡ Birra convalidata per ${participants.length} ${participants.length > 1 ? 'bevitori' : 'bevitore'}!`)
        : '🗑️ Foto eliminata e contatori/missione scalati (-1)!',
      'success'
    );
  };

  const handleDeleteAlbumMemory = async (memoryId) => {
    if (!activeLeagueId || !memoryId) return;
    deletePhotoFromCloudAlbum(activeLeagueId, memoryId);
    setAlbumPhotosMap(prev => {
      const next = { ...prev };
      delete next[memoryId];
      return next;
    });
    await updateLeagueSafelyOnCloud(activeLeagueId, (freshLeague) => ({
      ...freshLeague,
      history: (freshLeague.history || []).filter(h => h.id !== memoryId)
    }));
    setZoomedMemory(null);
    showToast('🗑️ Foto rimossa dall\'Album Sempre Noi.', 'warning');
  };
  const handleLogout = () => {
    if (streamRef.current) streamRef.current.getTracks().forEach(t => t.stop());
    setCurrentUser(null);
    setActiveLeagueId(null);
    showToast('Disconnesso. Credenziali ricordate.', 'warning');
  };

  const handleCreateLeague = async (e) => {
    e.preventDefault();
    if (!newLeagueName.trim()) return;
    const code = 'SN-' + Math.floor(1000 + Math.random() * 9000);
    const newL = {
      id: code,
      name: newLeagueName.trim(),
      adminId: currentUser.id,
      members: [{
        id: currentUser.id, name: currentUser.username, glassType: currentUser.glassType || 'weiss',
        points: 0, weekendPts: 0, beers: 0, liters: 0, yellowCards: 0, redCards: 0,
        captainActive: false, captainBeers: 0, captainBeersSubmitted: 0, captainVaultPoints: 0, captainVaultLiters: 0,
        captainExpiresAtMs: null, captainWeekUsed: null, rumenoUntil: null, lastDrinkAtMs: null, dailyDate: '', dailyCount: 0
      }],
      history: [],
      gazzetta: [],
      feed: []
    };
    setLeagues([newL, ...leagues]);
    await pushLeagueToCloud(newL);
    setActiveLeagueId(code);
    setShowCreateLeagueModal(false);
    setNewLeagueName('');
    showToast(`Lega "${newL.name}" creata!`, 'success');
  };

  const myMemberProfile = activeLeague?.members.find(m => m.id === currentUser?.id);
  const myCrushedCanActive = isCrushedCanActive(myMemberProfile);
  const currentGlassObj = useMemo(() => BEER_GLASS_TYPES.find(g => g.id === (currentUser?.glassType || 'weiss')) || BEER_GLASS_TYPES[0], [currentUser]);
  const hasUsedCaptainThisWeek = Boolean(myMemberProfile?.captainWeekUsed === currentWeekKey || (myMemberProfile?.captainUsedThisWeek && !myMemberProfile?.captainWeekUsed));

  const handleCopyInvite = (leagueObj, type) => {
    const shareUrl = `${window.location.origin}${window.location.pathname}?join=${encodeURIComponent(leagueObj.id)}&name=${encodeURIComponent(leagueObj.name)}&host=${encodeURIComponent(currentUser.username)}`;
    const txt = type === 'link' ? `🍺 Entra nella lega "${leagueObj.name}" su Sempre Noi! ${shareUrl}` : leagueObj.id;
    if (navigator.clipboard) navigator.clipboard.writeText(txt);
    setCopiedType(type);
    showToast(type === 'link' ? 'Link invito copiato!' : `Codice ${leagueObj.id} copiato!`, 'success');
    setTimeout(() => setCopiedType(null), 2500);
  };

const handleActivateCaptain = async () => {
    if (!activeLeagueId || !myMemberProfile) return;
    if (!captainWindowStatus.isOpen) return showToast(`🔒 ${captainWindowStatus.reason}`, 'danger');
    if (hasUsedCaptainThisWeek && !myMemberProfile.captainActive) return showToast('Bonus Capitano già usato questa settimana!', 'warning');

    const nowMs = Date.now();
    const expiresAtMs = nowMs + 4 * 60 * 60 * 1000;
    const weekKeyNow = getCurrentWeekKey();
    const captainStartNews = {
      id: `news_cap_start_${currentUser.id}_${nowMs}`,
      category: `FASCIA AL BRACCIO: CAPITAN ${currentUser.username.toUpperCase()} SCENDE IN CAMPO!`,
      icon: '🎖️',
      badgeColor: 'bg-purple-500 text-white',
      text: `${currentUser.username} si è stretto la fascia da Capitano al braccio ed è pronto per la grande serata! Il cronometro delle 4 ore è partito: calerà il poker di birre o finirà travolto dal malus di -20 punti?`,
      timestamp: new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }),
      dateLabel: new Date().toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' }),
      createdAtMs: nowMs
    };

    let alreadyUsedCloud = false;
    const saved = await updateLeagueSafelyOnCloud(activeLeagueId, (freshLeague) => {
      const freshMe = (freshLeague.members || []).find(m => m.id === currentUser.id);
      if (!freshMe) return null;
      if (freshMe.captainActive || freshMe.captainWeekUsed === weekKeyNow) {
        alreadyUsedCloud = true;
        return null;
      }
      return {
        ...freshLeague,
        gazzetta: filterActiveGazzettaNews([captainStartNews, ...(freshLeague.gazzetta || [])], nowMs),
        members: (freshLeague.members || []).map(m => m.id === currentUser.id ? {
          ...m,
          captainActive: true, captainBeers: 0, captainBeersSubmitted: 0, captainVaultPoints: 0, captainVaultLiters: 0,
          captainStartedAtMs: nowMs, captainExpiresAtMs: expiresAtMs, captainWeekUsed: weekKeyNow, captainUsedThisWeek: true
        } : m)
      };
    });

    if (alreadyUsedCloud) {
      return showToast('Bonus Capitano già attivato o usato questa settimana!', 'warning');
    }
    if (!saved) {
      return showToast('⚠️ Connessione debole: impossibile attivare il Capitano ora, riprova!', 'danger');
    }
    showToast('👑 Fascia da Capitano indossata! Timer 4h avviato e notizia inviata alla Gazzetta!', 'success');
  };

  const [cameraFacing, setCameraFacing] = useState('environment'); // 'environment' (posteriore) | 'user' (selfie)
  const [flashEnabled, setFlashEnabled] = useState(false);
  const [screenFlashActive, setScreenFlashActive] = useState(false);

  // Accende/Spegne la vera Torcia LED fisica sulla fotocamera posteriore
  const applyHardwareTorch = async (streamObj, turnOn) => {
    try {
      const track = streamObj?.getVideoTracks?.()[0];
      if (!track || !track.applyConstraints) return false;
      await track.applyConstraints({ advanced: [{ torch: Boolean(turnOn) }] });
      return true;
    } catch (e) {
      try {
        const track = streamObj?.getVideoTracks?.()[0];
        if (track?.applyConstraints) {
          await track.applyConstraints({ torch: Boolean(turnOn) });
          return true;
        }
      } catch (_) {}
      return false;
    }
  };

  const startCamera = async (overrideFacing) => {
    const targetFacing = typeof overrideFacing === 'string' ? overrideFacing : cameraFacing;
    setCapturedPhoto(null);

    if (streamRef.current) {
      await applyHardwareTorch(streamRef.current, false);
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: targetFacing },
          width: { ideal: 1440 },
          height: { ideal: 1080 }
        },
        audio: false
      });
      streamRef.current = stream;
      setCameraFacing(targetFacing);
      setIsCameraOpen(true);

      setTimeout(async () => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          try { await videoRef.current.play(); } catch (_) {}
        }
        // Aspetta 300ms che il sensore video posteriore sia attivo prima di dare tensione al LED
        if (flashEnabled && targetFacing === 'environment') {
          setTimeout(() => {
            applyHardwareTorch(stream, true);
          }, 300);
        }
      }, 100);
    } catch (err) {
      fallbackCameraInputRef.current?.click();
    }
  };

  const handleFlipCamera = async () => {
    const nextFacing = cameraFacing === 'environment' ? 'user' : 'environment';
    if (streamRef.current && cameraFacing === 'environment') {
      await applyHardwareTorch(streamRef.current, false);
    }
    startCamera(nextFacing);
  };

  const handleToggleFlash = async () => {
    const nextFlash = !flashEnabled;

    if (cameraFacing === 'environment' && streamRef.current) {
      const torchOk = await applyHardwareTorch(streamRef.current, nextFlash);
      setFlashEnabled(nextFlash);
      if (nextFlash) {
        showToast(
          torchOk
            ? '🔦 Torcia LED posteriore accesa!'
            : '⚠️ Questo obiettivo/browser blocca il LED dal web: prova su Chrome o usa il flash Selfie!',
          torchOk ? 'success' : 'warning'
        );
      } else {
        showToast('🌑 Torcia LED spenta', 'success');
      }
      return;
    }

    // Modalità Selfie ('user'): usa il Flash Schermo solo al momento dello scatto
    setFlashEnabled(nextFlash);
    showToast(
      nextFlash
        ? '⚡ Flash Selfie attivo! Lo schermo illuminerà il viso al momento dello scatto.'
        : '🌑 Flash Selfie disattivato',
      'success'
    );
  };

  const stopCameraStream = () => {
    if (streamRef.current) {
      applyHardwareTorch(streamRef.current, false);
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    setScreenFlashActive(false);
    setIsCameraOpen(false);
  };

  const captureInstantPhoto = async () => {
    if (!videoRef.current) return;

    const doCaptureFrame = () => {
      if (!videoRef.current) return;
      const rawW = videoRef.current.videoWidth || 1080;
      const rawH = videoRef.current.videoHeight || 810;
      const scale = Math.min(1, 1080 / rawW);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(rawW * scale);
      canvas.height = Math.round(rawH * scale);
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // Raddrizza l'effetto specchio se è un Selfie
      if (cameraFacing === 'user') {
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
      }

      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      setCapturedPhoto(canvas.toDataURL('image/jpeg', 0.88));
      stopCameraStream();
      showToast('📸 Foto Full HD (1080p) acquisita!', 'success');
    };

    // SOLO se siamo in modalità SELFIE ('user') usiamo il Flash Schermo bianco
    if (flashEnabled && cameraFacing === 'user') {
      setScreenFlashActive(true);
      setTimeout(() => {
        doCaptureFrame();
        setScreenFlashActive(false);
      }, 280);
    } else {
      // Sulla fotocamera posteriore ('environment') usa solo il LED fisico senza mai illuminare lo schermo
      if (flashEnabled && streamRef.current) {
        await applyHardwareTorch(streamRef.current, true);
      }
      doCaptureFrame();
    }
  };

  const handleFallbackCameraCapture = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      const img = new Image();
      const reader = new FileReader();
      reader.onload = (ev) => {
        img.onload = () => {
          const scale = Math.min(1, 1080 / img.width);
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          setCapturedPhoto(canvas.toDataURL('image/jpeg', 0.88));
          showToast('📸 Foto Full HD (1080p) acquisita!', 'success');
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    }
  };
const [beerTypeTier, setBeerTypeTier] = useState('classica');
  const [stappaCategory, setStappaCategory] = useState('birra'); // 'birra' | 'vino_drink'
  const [wineDrinkId, setWineDrinkId] = useState('vino_rosso');
  const [taggedMemberIds, setTaggedMemberIds] = useState([]);
  const [showTagSelector, setShowTagSelector] = useState(false);

  const handleToggleTagMember = (memberId) => {
    setTaggedMemberIds(prev => {
      const exists = prev.includes(memberId);
      const next = exists ? prev.filter(id => id !== memberId) : [...prev, memberId];
      // Se tagghi almeno 2 amici (siete 3+ membri della lega), accende in automatico "Sempre noi" (x1.3)
      if (next.length >= 2) setBonusSempreNoi(true);
      return next;
    });
  };

 

  const calculatedDrink = useMemo(() => {
    const gocciaBonus = gocciaStatus.isOpen && bonusGocciaDOro ? 3 : 0;
    const rainBonus = rainStatus.isOpen && bonusPioggia ? 2 : 0;
    const isWithin4h = Boolean(myMemberProfile?.captainActive && (!myMemberProfile?.captainExpiresAtMs || clockTick < Number(myMemberProfile.captainExpiresAtMs)));
    const eligibleForCaptainDouble = isWithin4h && (myMemberProfile?.captainBeersSubmitted || 0) < 4;

    if (stappaCategory === 'vino_drink') {
      const wdMap = {
        vino_rosso: { pts: 5, liters: 0.2, defaultTitle: 'Calice di Vino Rosso', formatLabel: 'Calice Vino Rosso (+5pt)', abvLabel: 'Rosso Fermo', styleLabel: 'Enoteca Sempre Noi' },
        vino_bianco: { pts: 5, liters: 0.2, defaultTitle: 'Calice di Vino Bianco', formatLabel: 'Calice Vino Bianco (+5pt)', abvLabel: 'Bianco Fresco', styleLabel: 'Enoteca Sempre Noi' },
        drink_leggero: { pts: 5, liters: 0.25, defaultTitle: 'Drink Leggero / Spritz', formatLabel: 'Drink Leggero (+5pt)', abvLabel: 'Aperitivo / Spritz', styleLabel: 'Cocktail Bar' },
        drink_forte: { pts: 7, liters: 0.25, defaultTitle: 'Drink Forte', formatLabel: 'Drink Forte (+7pt)', abvLabel: 'Cocktail Carico', styleLabel: 'Cocktail Bar' }
      };
      const picked = wdMap[wineDrinkId] || wdMap.vino_rosso;
      let baseSubtotal = picked.pts;
      if (bonusSempreNoi) baseSubtotal *= 1.3;
      baseSubtotal += gocciaBonus + rainBonus;

      const singleNormalPoints = Number(baseSubtotal.toFixed(1));
      const singleCaptainPoints = Number((baseSubtotal * 2).toFixed(1));
      const total = eligibleForCaptainDouble ? singleCaptainPoints : singleNormalPoints;

      return {
        total,
        singleNormalPoints,
        singleCaptainPoints,
        base: picked.pts,
        liters: picked.liters,
        mult: 1.0,
        qualityBonus: 0,
        typeBonus: 0,
        gocciaBonus,
        rainBonus,
        eligibleForCaptainDouble,
        nextCaptainSlot: eligibleForCaptainDouble ? (myMemberProfile?.captainBeersSubmitted || 0) + 1 : null,
        defaultTitle: picked.defaultTitle,
        formatLabel: picked.formatLabel,
        abvLabel: picked.abvLabel,
        styleLabel: picked.styleLabel
      };
    }

    const fMap = {
      piccola33: { pts: 3, liters: 0.33, label: '33cl (+3pt)' },
      spina50: { pts: 5, liters: 0.5, label: 'Media 50cl (+5pt)' },
      boccione66: { pts: 6.5, liters: 0.66, label: 'Boccione 66cl (+6.5pt)' },
      litro: { pts: 10, liters: 1.0, label: '1 litro (+10pt)' }
    };
    const aMap = {
      leggera: { mult: 1.0, label: 'Leggera fino a 5,6° (x1.0)' },
      media: { mult: 1.2, label: 'Media 5,6° - 7,5° (x1.2)' },
      forte: { mult: 1.4, label: 'Forte > 7,5° (x1.4)' }
    };
    const qMap = {
      industriale: { bonus: 0, label: 'Industriale (+0pt)' },
      artigianale: { bonus: 2, label: 'Artigianale (+2pt)' },
      spina: { bonus: 3, label: 'Alla spina (+3pt)' },
      rumeno: { bonus: -5, label: 'Passaporto Rumeno (-5pt)' }
    };
    const tMap = {
      classica: { bonus: 0, label: 'Lager/Pils/Weiss (+0pt)' },
      session: { bonus: 1.0, label: 'Session IPA/APA/Rossa (+1pt)' },
      ipa: { bonus: 1.5, label: 'IPA/Double IPA/Stout (+1.5pt)' },
      trappista: { bonus: 2.0, label: 'Trappista/Tripel/Quadrupel (+2pt)' }
    };

    const safeFormat = fMap[format] ? format : 'spina50';
    const safeType = tMap[beerTypeTier] ? beerTypeTier : 'classica';

    const base = fMap[safeFormat].pts;
    const liters = fMap[safeFormat].liters;
    const mult = aMap[abvTier].mult;
    const qualityBonus = qMap[qualityTier].bonus;
    const typeBonus = tMap[safeType].bonus;

    let baseSubtotal = (base * mult) + qualityBonus + typeBonus;
    if (bonusSempreNoi) baseSubtotal *= 1.3;
    baseSubtotal += gocciaBonus + rainBonus;

    const singleNormalPoints = Number(baseSubtotal.toFixed(1));
    const singleCaptainPoints = Number((baseSubtotal * 2).toFixed(1));
    const total = eligibleForCaptainDouble ? singleCaptainPoints : singleNormalPoints;

    return {
      total,
      singleNormalPoints,
      singleCaptainPoints,
      base, liters, mult, qualityBonus, typeBonus, gocciaBonus, rainBonus, eligibleForCaptainDouble,
      nextCaptainSlot: eligibleForCaptainDouble ? (myMemberProfile?.captainBeersSubmitted || 0) + 1 : null,
      defaultTitle: qualityTier === 'rumeno' ? 'Lattina da Battaglia' : 'Birra Fresca',
      formatLabel: fMap[safeFormat].label,
      abvLabel: aMap[abvTier].label,
      styleLabel: `${qMap[qualityTier].label} • ${tMap[safeType].label}`
    };
  }, [stappaCategory, wineDrinkId, format, abvTier, qualityTier, beerTypeTier, bonusSempreNoi, bonusGocciaDOro, bonusPioggia, gocciaStatus.isOpen, rainStatus.isOpen, myMemberProfile, clockTick]);

// --- STATI E FUNZIONI SLOT MACHINE IMPREVISTI SETTIMANALI ---
  const [isSpinningSlot, setIsSpinningSlot] = useState(false);
  const [slotPreviewIdx, setSlotPreviewIdx] = useState(0);

  const hasUsedMissionThisWeek = Boolean(
    myMemberProfile?.missionWeekUsed === currentWeekKey &&
    myMemberProfile?.activeMission
  );

const handleSpinMission = (forcedMissionId = null) => {
    if (!activeLeagueId || !myMemberProfile) return;
    if (isSpinningSlot) return;
    if (hasUsedMissionThisWeek && !isGodMode && !forcedMissionId) {
      return showToast('🔒 Hai già girato la Slot Machine questa settimana!', 'warning');
    }

    const weekKeyNow = getCurrentWeekKey();

    if (forcedMissionId) {
      const picked = WEEKLY_MISSIONS.find(x => x.id === forcedMissionId) || WEEKLY_MISSIONS[0];
      const nowMs = Date.now();
      updateLeagueSafelyOnCloud(activeLeagueId, (freshLeague) => ({
        ...freshLeague,
        members: (freshLeague.members || []).map(m => m.id === currentUser.id ? {
          ...m,
          missionWeekUsed: weekKeyNow,
          activeMission: {
            id: picked.id,
            startedAtMs: nowMs,
            expiresAtMs: nowMs + MISSION_DURATION_MS,
            status: 'active',
            logs: []
          }
        } : m)
      }));
      showToast(`⚡ Missione "${picked.title}" impostata in God Mode!`, 'success');
      return;
    }

    setIsSpinningSlot(true);
    let ticks = 0;
    const totalTicks = 20;
    const spinInterval = setInterval(() => {
      ticks += 1;
      setSlotPreviewIdx(prev => (prev + 1) % WEEKLY_MISSIONS.length);
      if (ticks >= totalTicks) {
        clearInterval(spinInterval);
        const randomPicked = WEEKLY_MISSIONS[Math.floor(Math.random() * WEEKLY_MISSIONS.length)];
        const nowMs = Date.now();
        setIsSpinningSlot(false);
        updateLeagueSafelyOnCloud(activeLeagueId, (freshLeague) => ({
          ...freshLeague,
          members: (freshLeague.members || []).map(m => m.id === currentUser.id ? {
            ...m,
            missionWeekUsed: weekKeyNow,
            activeMission: {
              id: randomPicked.id,
              startedAtMs: nowMs,
              expiresAtMs: nowMs + MISSION_DURATION_MS,
              status: 'active',
              logs: []
            }
          } : m)
        }));
        showToast(`🎰 Estratta "${randomPicked.title}" (${randomPicked.badgeLabel})! Se fallisci: -2 pt!`, 'success');
      }
    }, 110);
  };

  const handleGodResetMission = () => {
    if (!activeLeagueId || !currentUser) return;
    updateLeagueSafelyOnCloud(activeLeagueId, (freshLeague) => ({
      ...freshLeague,
      members: (freshLeague.members || []).map(m => m.id === currentUser.id ? {
        ...m,
        missionWeekUsed: null,
        activeMission: null
      } : m)
    }));
    showToast('🔄 Slot Machine resettata (God Mode)! Puoi rigirare.', 'success');
  };

  const handleAddBeer = async (e) => {
    e.preventDefault();
    if (!capturedPhoto) return showToast('⚠️ Scatta la foto prima di confermare!', 'danger');
    if (isSubmittingBeerRef.current) return;
    isSubmittingBeerRef.current = true;

    const nowMs = Date.now();
    const newBeerId = 'b_' + nowMs + '_' + Math.random().toString(36).slice(2, 6);
    const todayKey = getTodayDateKey();
    const isRumeno = stappaCategory === 'birra' && qualityTier === 'rumeno';

    try {
      const validTaggedMembers = (activeLeague?.members || []).filter(
        m => m.id !== currentUser.id && taggedMemberIds.includes(m.id)
      );
      const allDrinkingMembers = [
        myMemberProfile || { id: currentUser.id, name: currentUser.username, glassType: currentUser.glassType || 'weiss' },
        ...validTaggedMembers
      ];

      let reachedTargetOnUpload = false;
      let activeMissionDef = null;

      allDrinkingMembers.forEach(m => {
        const mMission = m?.activeMission || null;
        if (mMission && mMission.status === 'active' && (!mMission.expiresAtMs || nowMs < Number(mMission.expiresAtMs))) {
          const mDef = WEEKLY_MISSIONS.find(x => x.id === mMission.id) || null;
          const companions = allDrinkingMembers.filter(x => x.id !== m.id);
          const hasTaggedBench = companions.some(tm => getMemberStreakLevel(tm, nowMs) === 'bench');
          const nextLogs = [...(mMission.logs || []), {
            beerId: newBeerId, ts: nowMs, approved: false, category: stappaCategory,
            format, liters: calculatedDrink.liters, abvTier, qualityTier, beerTypeTier, hasTaggedBench
          }];
          if (m.id === currentUser.id) {
            reachedTargetOnUpload = evaluateMissionProgress(mMission.id, nextLogs, false).completed;
            activeMissionDef = mDef;
          }
        }
      });

      const participants = allDrinkingMembers.map(m => {
        const mWithin4h = Boolean(m?.captainActive && (!m?.captainExpiresAtMs || nowMs < Number(m.captainExpiresAtMs)));
        const mCapEligible = mWithin4h && (m?.captainBeersSubmitted || 0) < 4;
        const basePts = mCapEligible ? calculatedDrink.singleCaptainPoints : calculatedDrink.singleNormalPoints;
        return {
          id: m.id,
          name: m.name,
          glassType: m.glassType || 'weiss',
          points: Number(basePts.toFixed(1)),
          isCaptainBeer: mCapEligible,
          captainSlot: mCapEligible ? (m?.captainBeersSubmitted || 0) + 1 : null
        };
      });
      const participantMap = new Map(participants.map(p => [p.id, p]));
      const namesLabel = participants.map(p => p.name).join(', ');

      const newsItems = [];
      allDrinkingMembers.forEach(m => {
        if (m?.lastDrinkAtMs && (nowMs - Number(m.lastDrinkAtMs)) >= 5 * 24 * 60 * 60 * 1000) {
          const daysOff = Math.floor((nowMs - Number(m.lastDrinkAtMs)) / (24 * 60 * 60 * 1000));
          newsItems.push({
            id: `news_pentito_${m.id}_${nowMs}`,
            category: 'IL PENTITO',
            icon: '🚨',
            badgeColor: 'bg-purple-500 text-white',
            text: `Il rincoglionito (${m.name}) è tornato a bere dopo ${daysOff} giorni di astinenza!`,
            timestamp: new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }),
            dateLabel: new Date().toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' }),
            createdAtMs: nowMs
          });
        }
      });

      if (isRumeno) {
        newsItems.push({
          id: 'news_deg_' + nowMs,
          category: 'ALLARME DEGRADO',
          icon: '🥫',
          badgeColor: 'bg-red-600 text-white',
          text: `${namesLabel} ${participants.length > 1 ? 'hanno stappato' : 'ha stappato'} un Passaporto Rumeno (${beerTitle.trim() || 'Ceres/Tennent\'s/Faxe'}). Chiudete le finestre!`,
          timestamp: new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }),
          dateLabel: new Date().toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' }),
          createdAtMs: nowMs
        });
      }
      if (gocciaStatus.isOpen && bonusGocciaDOro) {
        newsItems.push({
          id: 'news_colazione_' + nowMs,
          category: 'COLAZIONE DEI CAMPIONI',
          icon: '☀️',
          badgeColor: 'bg-amber-400 text-slate-950',
          text: `Non è neanche mezzogiorno e mezza e ${namesLabel} ${participants.length > 1 ? 'hanno già stappato' : 'ha già stappato'}. Inchinatevi!`,
          timestamp: new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }),
          dateLabel: new Date().toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' }),
          createdAtMs: nowMs
        });
      }

      const activeBonuses = [];
      if (participants.length > 1) activeBonuses.push(`🍻 Brindisi di Gruppo (${participants.length} bevitori)`);
      if (isRumeno) activeBonuses.push('Passaporto Rumeno (-5pt • 🥫 24h)');
      if (bonusSempreNoi) activeBonuses.push('Sempre noi (x1.3)');
      if (gocciaStatus.isOpen && bonusGocciaDOro) activeBonuses.push("Goccia d'Oro (+3pt)");
      if (rainStatus.isOpen && bonusPioggia) activeBonuses.push('🌧️ Terreno Scivoloso (+2pt • Solo fuori casa)');
      if (activeMissionDef) {
        activeBonuses.push(
          reachedTargetOnUpload
            ? `🎰 Missione: ${activeMissionDef.title} (${activeMissionDef.badgeLabel} al 2/2 VAR)`
            : `🎰 Tappa Missione: ${activeMissionDef.title}`
        );
      }
      participants.filter(p => p.isCaptainBeer).forEach(p => {
        activeBonuses.push(`👑 CAP ${p.name} (${p.captainSlot}/4 • x2)`);
      });

      const isCapSlot = calculatedDrink.eligibleForCaptainDouble;
      const newBeer = {
        id: newBeerId,
        inVarCloud: true,
        playerId: currentUser.id,
        playerName: currentUser.username,
        glassType: currentUser.glassType || 'weiss',
        taggedIds: validTaggedMembers.map(m => m.id),
        taggedNames: validTaggedMembers.map(m => m.name),
        participants,
        beerName: beerTitle.trim() || calculatedDrink.defaultTitle || 'Birra Fresca',
        formatId: format,
        liters: calculatedDrink.liters,
        formatLabel: calculatedDrink.formatLabel,
        abvLabel: calculatedDrink.abvLabel,
        styleLabel: calculatedDrink.styleLabel,
        isRumeno,
        isCaptainBeer: isCapSlot,
        captainSlot: calculatedDrink.nextCaptainSlot,
        points: calculatedDrink.total,
        baseNormalPoints: calculatedDrink.singleNormalPoints,
        timestamp: new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }),
        createdAtMs: nowMs,
        location: participants.length > 1 ? `Brindisi (${participants.length} al tavolo)` : (bonusSempreNoi ? 'Tavolata "Sempre noi"' : 'Fotocamera Live'),
        photoUrl: capturedPhoto,
        bonuses: activeBonuses,
        approvals: [],
        varVotes: [],
        status: 'pending_var'
      };

      const photoSaved = await saveVarBeerToCloud(activeLeagueId, newBeer);
      if (!photoSaved) {
        return showToast('⚠️ Connessione debole: la foto non è arrivata al server! Riprova a caricarla.', 'danger');
      }

      let myNewStreak = 0;
      const leagueSaved = await updateLeagueSafelyOnCloud(activeLeagueId, (freshLeague) => {
        const freshMembers = freshLeague.members || [];
        const freshDrinkingMembers = freshMembers.filter(m => participantMap.has(m.id));
        return {
          ...freshLeague,
          feed: [newBeer, ...(freshLeague.feed || []).filter(f => f.id !== newBeerId)],
          gazzetta: filterActiveGazzettaNews([...newsItems, ...(freshLeague.gazzetta || [])], nowMs),
          members: freshMembers.map(m => {
            const part = participantMap.get(m.id);
            if (!part) return m;
            const mPrevStreak = getActiveSessionStreak(m, nowMs);
            const nextStreak = mPrevStreak + 1;
            if (m.id === currentUser.id) myNewStreak = nextStreak;

            // Accoda il log direttamente sui dati freschi della missione su Firebase
            let nextMission = m.activeMission;
            if (nextMission && nextMission.status === 'active' && (!nextMission.expiresAtMs || nowMs < Number(nextMission.expiresAtMs))) {
              const companions = freshDrinkingMembers.filter(x => x.id !== m.id);
              const hasTaggedBench = companions.some(tm => getMemberStreakLevel(tm, nowMs) === 'bench');
              const currentDrinkLog = {
                beerId: newBeerId,
                ts: nowMs,
                approved: false,
                category: stappaCategory,
                format,
                liters: calculatedDrink.liters,
                abvTier,
                qualityTier,
                beerTypeTier,
                hasTaggedBench
              };
              nextMission = {
                ...nextMission,
                logs: [...(nextMission.logs || []), currentDrinkLog]
              };
            }

            return {
              ...m,
              rumenoUntil: isRumeno ? nowMs + 24 * 3600000 : m.rumenoUntil,
              captainBeersSubmitted: part.isCaptainBeer ? (m.captainBeersSubmitted || 0) + 1 : m.captainBeersSubmitted,
              activeMission: nextMission,
              lastDrinkAtMs: nowMs,
              dailyDate: todayKey,
              dailyCount: nextStreak
            };
          })
        };
      });

      if (!leagueSaved) {
        deleteVarBeerFromCloud(activeLeagueId, newBeerId);
        return showToast('⚠️ Errore di sincronizzazione: riprova a inviare la birra.', 'danger');
      }

      if (myNewStreak >= 1 && myNewStreak <= 3) setPersonalDisclaimer(PERSONAL_DISCLAIMERS[myNewStreak]);
      setBeerTitle('');
      setCapturedPhoto(null);
      setBonusSempreNoi(false);
      setBonusPioggia(false);
      setTaggedMemberIds([]);
      setShowTagSelector(false);
      showToast(
        reachedTargetOnUpload && activeMissionDef
          ? `🎯 Tempo centrato per "${activeMissionDef.title}"! Appena il VAR conferma le foto incassi ${activeMissionDef.badgeLabel}!`
          : participants.length > 1
          ? `🍻 Brindisi di ${participants.length} amici inviato in Sala VAR!`
          : `📸 Birra inviata in Sala VAR (${calculatedDrink.total >= 0 ? `+${calculatedDrink.total}` : calculatedDrink.total} pt in palio)!`,
        'success'
      );
      setActiveTab('var');
    } finally {
      isSubmittingBeerRef.current = false;
    }
  };

  const handleApproveBeer = async (beerId) => {
    const target = (activeLeague?.feed || []).find(item => item.id === beerId);
    if (!target) return;
    if (isUserInBeerGroup(target, currentUser.id)) {
      return showToast('⚠️ Fai parte di questo brindisi: devono confermare 2 amici esterni!', 'warning');
    }
    if ((target.approvals || []).includes(currentUser.id)) return;
    if (varActionInFlightRef.current.has(beerId)) return;
 varActionInFlightRef.current.add(beerId);
 try {
    let outcome = null;

    const saved = await updateLeagueSafelyOnCloud(activeLeagueId, (freshLeague) => {
      const freshTarget = (freshLeague.feed || []).find(item => item.id === beerId);
      if (!freshTarget) return null;
      if (isBeerAlreadyJudged(freshLeague.history, beerId)) {
     if (freshTarget.inVarCloud) deleteVarBeerFromCloud(activeLeagueId, beerId);
     return null;
   }
      if ((freshTarget.approvals || []).includes(currentUser.id)) return null;

      const newApprovals = [...(freshTarget.approvals || []), currentUser.id];
      const reached2 = newApprovals.length >= 2;
      const nowMs = Date.now();

      const participants = (freshTarget.participants && freshTarget.participants.length > 0)
        ? freshTarget.participants
        : [{
            id: freshTarget.playerId,
            name: freshTarget.playerName,
            glassType: freshTarget.glassType || 'weiss',
            points: freshTarget.points,
            isCaptainBeer: Boolean(freshTarget.isCaptainBeer),
            captainSlot: freshTarget.captainSlot || null
          }];
      const participantMap = new Map(participants.map(p => [p.id, p]));
      const prevSorted = [...(freshLeague.members || [])].sort((a, b) => b.points - a.points);
      const prevLeader = prevSorted[0];

      const updatedFeed = reached2
        ? (freshLeague.feed || []).filter(item => item.id !== beerId)
        : (freshLeague.feed || []).map(item => item.id === beerId ? { ...item, approvals: newApprovals } : item);
      const drinkL = Number(freshTarget.liters || 0.5);

      const missionBonusByPlayer = {};
      const missionNewsList = [];
      let missionUnlockedSummary = null;

      const updatedMembers = reached2 ? (freshLeague.members || []).map(m => {
        const part = participantMap.get(m.id);
        if (!part) return m;
        const pPts = Number(part.points ?? freshTarget.points);

        const { updatedMission, bonusAwarded, completedDef } = applyMissionVarDecision(m, beerId, 'approve', nowMs);
        missionBonusByPlayer[m.id] = bonusAwarded;

        if (completedDef) {
          missionUnlockedSummary = { playerName: m.name, title: completedDef.title, badge: completedDef.badgeLabel };
          missionNewsList.push({
            id: `news_mission_ok_${m.id}_${nowMs}`,
            category: `IMPRESA SLOT: ${completedDef.title.toUpperCase()}!`,
            icon: '🎰',
            badgeColor: 'bg-amber-400 text-slate-950',
            text: `${m.name} vede tutte le sue birre confermate dal VAR, completa la missione "${completedDef.title}" e incassa ${completedDef.badgeLabel}!`,
            timestamp: new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }),
            dateLabel: new Date().toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' }),
            createdAtMs: nowMs
          });
        }

        if (part.isCaptainBeer && m.captainActive) {
          return {
            ...m,
            points: Number((m.points + bonusAwarded).toFixed(1)),
            weekendPts: Number(((m.weekendPts || 0) + bonusAwarded).toFixed(1)),
            captainBeers: (m.captainBeers || 0) + 1,
            captainVaultPoints: Number(((m.captainVaultPoints || 0) + pPts).toFixed(1)),
            captainVaultLiters: Number(((m.captainVaultLiters || 0) + drinkL).toFixed(2)),
            activeMission: updatedMission,
            rumenoUntil: freshTarget.isRumeno ? (nowMs + 24 * 3600000) : m.rumenoUntil
          };
        }
        return {
          ...m,
          points: Number((m.points + pPts + bonusAwarded).toFixed(1)),
          weekendPts: Number(((m.weekendPts || 0) + pPts + bonusAwarded).toFixed(1)),
          beers: (m.beers || 0) + 1,
          liters: Number(((m.liters ?? ((m.beers || 0) * 0.5)) + drinkL).toFixed(2)),
          activeMission: updatedMission,
          rumenoUntil: freshTarget.isRumeno ? (nowMs + 24 * 3600000) : m.rumenoUntil
        };
      }) : (freshLeague.members || []);

      let updatedGazzetta = filterActiveGazzettaNews([...missionNewsList, ...(freshLeague.gazzetta || [])], nowMs);
      if (reached2 && updatedMembers.length > 1) {
        const newSorted = [...updatedMembers].sort((a, b) => b.points - a.points);
        const newLeader = newSorted[0];
        if (prevLeader && newLeader && prevLeader.id !== newLeader.id && participantMap.has(newLeader.id)) {
          const overtakeNews = {
            id: 'news_sorpasso_' + nowMs,
            category: 'SORPASSO IN CURVA',
            icon: '🏎️',
            badgeColor: 'bg-emerald-500 text-slate-950',
            text: `${newLeader.name} si prende la Pole Position (${newLeader.points} pt)! ${prevLeader.name} scivola dietro!`,
            timestamp: new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }),
            dateLabel: new Date().toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' }),
            createdAtMs: nowMs
          };
          updatedGazzetta = filterActiveGazzettaNews([overtakeNews, ...updatedGazzetta], nowMs);
        }
      }

      const drinkDate = new Date(freshTarget.createdAtMs || nowMs);
      const newMemories = reached2
        ? participants.map((part, idx) => ({
            id: idx === 0 ? freshTarget.id : `${freshTarget.id}_${part.id}`,
            photoId: freshTarget.id,
            playerId: part.id,
            playerName: part.name,
            glassType: part.glassType || freshTarget.glassType || 'weiss',
            beerName: freshTarget.beerName || 'Birra Fresca',
            formatLabel: freshTarget.formatLabel || '',
            abvLabel: freshTarget.abvLabel || '',
            styleLabel: freshTarget.styleLabel || '',
            hasPhoto: Boolean(freshTarget.hasPhoto || freshTarget.photoUrl),
            photoUrl: null,
            isCaptainBeer: Boolean(part.isCaptainBeer),
            points: Number((Number(part.points ?? freshTarget.points) + Number(missionBonusByPlayer[part.id] || 0)).toFixed(1)),
            liters: drinkL,
            timestampMs: freshTarget.createdAtMs || nowMs,
            dateStr: drinkDate.toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: 'numeric' }),
            timeStr: freshTarget.timestamp || drinkDate.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })
          }))
        : [];

      const updatedHistory = newMemories.length > 0 ? [...newMemories, ...(freshLeague.history || [])] : (freshLeague.history || []);
      const draft = { ...freshLeague, feed: updatedFeed, members: updatedMembers, history: updatedHistory, gazzetta: updatedGazzetta };
      const { updatedLeague: finalL } = settleExpiredCaptainsInLeague(draft, nowMs);

      const extraRemovedBeers = updatedFeed.filter(
        oldB => !(finalL.feed || []).some(newB => newB.id === oldB.id)
      );
      const extraModifiedBeers = (finalL.feed || []).filter(newB => {
        const oldB = updatedFeed.find(b => b.id === newB.id);
        return newB.inVarCloud && oldB && (oldB.participants?.length || 0) !== (newB.participants?.length || 0);
      });

      outcome = { freshTarget, newApprovals, reached2, participants, missionUnlockedSummary, extraRemovedBeers, extraModifiedBeers };
      return finalL;
    });

    if (!saved || !outcome) return;

    const { freshTarget, newApprovals, reached2, participants, missionUnlockedSummary, extraRemovedBeers, extraModifiedBeers } = outcome;
    if (reached2) {
      const photoToArchive = await resolveVarPhoto(activeLeagueId, freshTarget);
      if (photoToArchive) {
        const polaroid = await savePhotoToCloudAlbum(activeLeagueId, freshTarget.id, photoToArchive);
        setAlbumPhotosMap(prev => ({ ...prev, [freshTarget.id]: polaroid }));
      }
      if (freshTarget.inVarCloud) {
        await deleteVarBeerFromCloud(activeLeagueId, beerId);
      }
    } else if (freshTarget.inVarCloud) {
      saveVarBeerToCloud(activeLeagueId, { ...freshTarget, approvals: newApprovals });
    }
    extraRemovedBeers.forEach(b => { if (b.inVarCloud) deleteVarBeerFromCloud(activeLeagueId, b.id); });
    extraModifiedBeers.forEach(b => saveVarBeerToCloud(activeLeagueId, b));

    if (reached2) {
      showToast(
        missionUnlockedSummary
          ? `🎰 Birra confermata e Missione "${missionUnlockedSummary.title}" completata da ${missionUnlockedSummary.playerName} (${missionUnlockedSummary.badge})!`
          : participants.length > 1
          ? `🍻 Brindisi confermato (2/2)! Punti accreditati a tutti i ${participants.length} partecipanti!`
          : `🍻 Birra confermata (2/2)! Foto salvata nell'Album!`,
        'success'
      );
    } else {
      showToast('✅ 1ª Conferma registrata (1/2)!', 'success');
    }
    } finally {
   varActionInFlightRef.current.delete(beerId);
 }
  };

  // --- SALA VAR: IL PROPRIETARIO RITIRA/CANCELLA LA PROPRIA FOTO CARICATA PER ERRORE ---
  const handleDeleteOwnBeer = async (beerItem) => {
    if (!beerItem || !activeLeagueId) return;
    if (beerItem.playerId !== currentUser.id) {
      showToast('⚠️ Solo chi ha scattato la foto può ritirarla!', 'warning');
      return;
    }
    if ((beerItem.varVotes || []).length > 0) {
      showToast('🚨 Troppo tardi! Hai già una segnalazione VAR su questa foto, non puoi più ritirarla!', 'danger');
      return;
    }

    let rejectReason = null;
    let deletedTarget = null;

    const saved = await updateLeagueSafelyOnCloud(activeLeagueId, (freshLeague) => {
      const freshTarget = (freshLeague.feed || []).find(item => item.id === beerItem.id);
      if (!freshTarget) {
        rejectReason = 'gone';
        return null;
      }
      if ((freshTarget.varVotes || []).length > 0) {
        rejectReason = 'var';
        return null;
      }

      const nowMs = Date.now();
      const participants = (freshTarget.participants && freshTarget.participants.length > 0)
        ? freshTarget.participants
        : [{ id: freshTarget.playerId, isCaptainBeer: Boolean(freshTarget.isCaptainBeer) }];
      const participantMap = new Map(participants.map(p => [p.id, p]));
      const updatedFeed = (freshLeague.feed || []).filter(item => item.id !== freshTarget.id);

      const updatedMembers = (freshLeague.members || []).map(m => {
        const part = participantMap.get(m.id);
        if (!part) return m;

        const mOtherBeersInVar = updatedFeed.filter(b => isUserInBeerGroup(b, m.id) && b.createdAtMs);
        const mHistoryBeers = (freshLeague.history || []).filter(h => h.playerId === m.id && h.timestampMs && !h.isPenalty);
        const latestPrevMs = [
          ...mOtherBeersInVar.map(b => Number(b.createdAtMs)),
          ...mHistoryBeers.map(h => Number(h.timestampMs))
        ].sort((a, b) => b - a)[0] || null;

        const currentStreak = getActiveSessionStreak(m, nowMs);
        const nextStreak = Math.max(0, currentStreak - 1);
        const { updatedMission } = applyMissionVarDecision(m, freshTarget.id, 'remove', nowMs);

        return {
          ...m,
          dailyCount: nextStreak,
          lastDrinkAtMs: nextStreak > 0 ? (latestPrevMs || m.lastDrinkAtMs) : latestPrevMs,
          rumenoUntil: freshTarget.isRumeno ? null : m.rumenoUntil,
          activeMission: updatedMission,
          captainBeersSubmitted: part.isCaptainBeer
            ? Math.max(0, (m.captainBeersSubmitted || 1) - 1)
            : m.captainBeersSubmitted
        };
      });

      deletedTarget = freshTarget;
      return { ...freshLeague, feed: updatedFeed, members: updatedMembers };
    });

    if (rejectReason === 'var') {
      return showToast('🚨 Troppo tardi! Un amico ha appena chiamato il VAR su questa foto!', 'danger');
    }
    if (rejectReason === 'gone') {
      return showToast('ℹ️ Questa foto è già stata giudicata in Sala VAR!', 'warning');
    }
    if (!saved || !deletedTarget) return;

    if (deletedTarget.inVarCloud) deleteVarBeerFromCloud(activeLeagueId, deletedTarget.id);
    showToast('🗑️ Foto ritirata! Contatori e tappa missione riportati indietro (-1).', 'warning');
  };

  const handleOpenVarModal = (beerItem) => {
    if (isUserInBeerGroup(beerItem, currentUser.id)) {
      return showToast('⚠️ Fai parte di questo brindisi: non puoi chiamare il VAR!', 'warning');
    }
    const existingFirstVote = (beerItem.varVotes || [])[0];
    setSelectedPenaltyId(existingFirstVote?.reasonId || 'simulation');
    setVarModalBeer(beerItem);
  };

  const handleConfirmVarCall = async () => {
    if (!varModalBeer || !activeLeagueId) return;
    const targetBeerId = varModalBeer.id;
    const opt = VAR_PENALTY_OPTIONS.find(o => o.id === selectedPenaltyId) || VAR_PENALTY_OPTIONS[1];
    const malus = Number(opt.penaltyPts);
    setVarModalBeer(null);
if (varActionInFlightRef.current.has(targetBeerId)) return;
 varActionInFlightRef.current.add(targetBeerId);
 try {
    let outcome = null;

    const saved = await updateLeagueSafelyOnCloud(activeLeagueId, (freshLeague) => {
      const freshTarget = (freshLeague.feed || []).find(item => item.id === targetBeerId);
      if (!freshTarget) return null;
      if (isBeerAlreadyJudged(freshLeague.history, targetBeerId)) {
     if (freshTarget.inVarCloud) deleteVarBeerFromCloud(activeLeagueId, targetBeerId);
     return null;
   }
      if ((freshTarget.varVotes || []).some(v => v.voterId === currentUser.id)) return null;
      if ((freshTarget.approvals || []).includes(currentUser.id)) return null;

      const votes = [
        ...(freshTarget.varVotes || []),
        { voterId: currentUser.id, voterName: currentUser.username, reasonId: opt.id, reasonLabel: opt.label }
      ];
      const reached2 = votes.length >= 2;
      const nowMs = Date.now();

      const participants = (freshTarget.participants && freshTarget.participants.length > 0)
        ? freshTarget.participants
        : [{ id: freshTarget.playerId, name: freshTarget.playerName, isCaptainBeer: Boolean(freshTarget.isCaptainBeer) }];
      const participantMap = new Map(participants.map(p => [p.id, p]));

      const updatedFeed = reached2
        ? (freshLeague.feed || []).filter(item => item.id !== targetBeerId)
        : (freshLeague.feed || []).map(item => item.id === targetBeerId ? { ...item, varVotes: votes } : item);

      const updatedMembers = reached2 ? (freshLeague.members || []).map(m => {
        const part = participantMap.get(m.id);
        if (!part) return m;
        const curStreak = getActiveSessionStreak(m, nowMs);
        const { updatedMission } = applyMissionVarDecision(m, targetBeerId, 'remove', nowMs);
        return {
          ...m,
          points: Number((m.points - malus).toFixed(1)),
          weekendPts: Number(((m.weekendPts || 0) - malus).toFixed(1)),
          dailyCount: Math.max(0, curStreak - 1),
          rumenoUntil: freshTarget.isRumeno ? null : m.rumenoUntil,
          activeMission: updatedMission,
          captainBeersSubmitted: part.isCaptainBeer ? Math.max(0, (m.captainBeersSubmitted || 1) - 1) : m.captainBeersSubmitted,
          yellowCards: opt.id === 'yellow' ? (m.yellowCards || 0) + 1 : (m.yellowCards || 0),
          simulations: opt.id === 'simulation' ? (m.simulations || 0) + 1 : (m.simulations || 0),
          redCards: opt.id === 'red' ? (m.redCards || 0) + 1 : (m.redCards || 0)
        };
      }) : (freshLeague.members || []);

      const penaltyMemories = reached2
        ? participants.map(part => ({
            id: `pen_var_${targetBeerId}_${part.id}`,
            playerId: part.id,
            playerName: part.name,
            beerName: `Sanzione VAR (${opt.id})`,
            points: -malus,
            liters: 0,
            isPenalty: true,
            hasPhoto: false,
            photoUrl: null,
            timestampMs: nowMs
          }))
        : [];

      const updatedHistory = penaltyMemories.length > 0 ? [...penaltyMemories, ...(freshLeague.history || [])] : (freshLeague.history || []);
      outcome = { freshTarget, votes, reached2, participants };
      return { ...freshLeague, feed: updatedFeed, members: updatedMembers, history: updatedHistory };
    });

    if (!saved || !outcome) return;

    const { freshTarget, votes, reached2, participants } = outcome;
    if (freshTarget.inVarCloud) {
      if (reached2) {
        deleteVarBeerFromCloud(activeLeagueId, targetBeerId);
      } else {
        saveVarBeerToCloud(activeLeagueId, { ...freshTarget, varVotes: votes });
      }
    }

    if (reached2) {
      showToast(
        participants.length > 1
          ? `🚨 VAR Confermato (2/2)! Stangata da -${malus} pt applicata a tutti i ${participants.length} partecipanti!`
          : `🚨 VAR Confermato (2/2)! Applicato malus -${malus} pt!`,
        'danger'
      );
    } else {
      showToast(`🖥️ 1ª Segnalazione VAR (1/2) per -${malus} pt!`, 'warning');
    }
    } finally {
   varActionInFlightRef.current.delete(targetBeerId);
 }
  };

  const sortedMembers = useMemo(() => [...(activeLeague?.members || [])].sort((a, b) => b.points - a.points), [activeLeague]);
  const leaderPoints = sortedMembers[0]?.points || 0;

  const [alboViewMode, setAlboViewMode] = useState('globale'); // 'globale' | 'mensile'
  const currentMonthKey = useMemo(() => {
    const d = new Date(clockTick);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }, [clockTick]);
  const [selectedAlboMonth, setSelectedAlboMonth] = useState(currentMonthKey);

  const availableAlboMonths = useMemo(() => {
    const set = new Set([currentMonthKey]);
    (activeLeague?.history || []).forEach(h => {
      if (!h?.timestampMs) return;
      const d = new Date(Number(h.timestampMs));
      set.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    });
    return Array.from(set).sort().reverse().map(key => {
      const [y, m] = key.split('-').map(Number);
      const label = new Date(y, m - 1, 1).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
      return { key, label, isClosed: key < currentMonthKey };
    });
  }, [activeLeague?.history, currentMonthKey]);

  const alboRecords = useMemo(() => {
    const members = activeLeague?.members || [];
    const history = activeLeague?.history || [];
    if (members.length === 0) return [];

    const isMonthly = alboViewMode === 'mensile';
    const targetMonth = selectedAlboMonth || currentMonthKey;

    // Filtra i drink confermati (tutti per il Globale, solo del mese scelto per la Classifica Mensile)
    const filteredHistory = isMonthly
      ? history.filter(h => {
          if (!h?.timestampMs) return false;
          const d = new Date(Number(h.timestampMs));
          const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
          return key === targetMonth;
        })
      : history;

    // Calcolo Finestra Mobile di 24 ore continue (non si azzera a mezzanotte)
    const WINDOW_24H = 24 * 60 * 60 * 1000;
    const statsByMember = {};
    members.forEach(m => {
      statsByMember[m.id] = { pts: 0, beers: 0, liters: 0, drinks: [] };
    });

    filteredHistory.forEach(h => {
      const st = statsByMember[h.playerId];
      if (!st) return;
      // Se è un malus VAR/Capitano/Slot o una birra di un Capitano fallito, aggiorna i punti senza aggiungere birre o litri
      if (h.isPenalty || h.isFailedCaptain) {
        st.pts += Number(h.points || 0);
        return;
      }
      const pts = Number(h.points || 0);
      const lit = Number(h.liters || 0.5);
      st.pts += pts;
      st.beers += 1;
      st.liters += lit;
      if (h.timestampMs) {
        st.drinks.push({ ts: Number(h.timestampMs), liters: lit, pts });
      }
    });

    members.forEach(m => {
      const st = statsByMember[m.id];
      st.drinks.sort((a, b) => a.ts - b.ts);
      let maxCount24h = 0;
      let maxLiters24h = 0;

      for (let i = 0; i < st.drinks.length; i++) {
        let count = 0;
        let litSum = 0;
        const startTs = st.drinks[i].ts;
        for (let j = i; j < st.drinks.length; j++) {
          if (st.drinks[j].ts - startTs <= WINDOW_24H) {
            count += 1;
            litSum += st.drinks[j].liters;
          } else {
            break;
          }
        }
        if (count > maxCount24h || (count === maxCount24h && litSum > maxLiters24h)) {
          maxCount24h = count;
          maxLiters24h = litSum;
        }
      }

      // Se nel Globale non ci sono ancora timestamp storici salvati, usa il valore base del profilo
      if (!isMonthly && maxCount24h === 0 && (m.beers || 0) > 0) {
        maxCount24h = Math.max(1, Math.ceil((m.beers || 0) / 2));
        maxLiters24h = Number((maxCount24h * 0.5).toFixed(1));
      }

      st.max24hCount = maxCount24h;
      st.max24hLiters = maxLiters24h;
    });

    const getPts = (m) => isMonthly ? Number(statsByMember[m.id].pts.toFixed(1)) : Number(m.points || 0);
    const getLiters = (m) => isMonthly ? Number(statsByMember[m.id].liters.toFixed(1)) : Number((m.liters ?? (m.beers || 0) * 0.5).toFixed(1));
    const getBeers = (m) => isMonthly ? statsByMember[m.id].beers : (m.beers || 0);

    const mvp = [...members].sort((a, b) => getPts(b) - getPts(a) || getLiters(b) - getLiters(a))[0];
    const lemans = [...members].sort((a, b) =>
      statsByMember[b.id].max24hCount - statsByMember[a.id].max24hCount ||
      statsByMember[b.id].max24hLiters - statsByMember[a.id].max24hLiters ||
      getPts(b) - getPts(a)
    )[0];
    const idrovora = [...members].sort((a, b) => getLiters(b) - getLiters(a) || getPts(b) - getPts(a))[0];
    const bioWinner = [...members].sort((a, b) => getBeers(a) - getBeers(b) || getPts(a) - getPts(b))[0];

    const records = [
      {
        id: 'mvp',
        title: isMonthly ? 'MVP del Mese' : 'MVP Globale',
        subtitle: isMonthly ? 'Campione di punti del mese' : 'Il GOAT assoluto della lega',
        drawingType: 'goat',
        member: mvp,
        statBadge: `${getPts(mvp)} pt • ${getBeers(mvp)} drink`,
        accent: 'border-amber-400/50 bg-gradient-to-r from-amber-500/15 to-slate-900'
      },
      {
        id: 'lemans',
        title: '24 Ore di Le Mans',
        subtitle: 'Record in 24h continue (senza stop a mezzanotte)',
        drawingType: 'lemans',
        member: lemans,
        statBadge: `${statsByMember[lemans.id].max24hCount} in 24h (${statsByMember[lemans.id].max24hLiters.toFixed(1)}L)`,
        accent: 'border-sky-400/50 bg-gradient-to-r from-sky-500/15 to-slate-900'
      },
      {
        id: 'idrovora',
        title: "L'Idrovora",
        subtitle: isMonthly ? 'Massimo litri scolati nel mese' : 'Massimo litri scolati di sempre',
        drawingType: 'idrovora',
        member: idrovora,
        statBadge: `${getLiters(idrovora)} L`,
        accent: 'border-emerald-400/50 bg-gradient-to-r from-emerald-500/15 to-slate-900'
      }
    ];

    // La 4ª categoria (Bicchiere biodegradabile) compare SOLO nella vista Globale
    if (!isMonthly) {
      records.push({
        id: 'bio_glass',
        title: 'Bicchiere Biodegradabile',
        subtitle: 'Meno birre stappate in assoluto',
        drawingType: 'bio',
        member: bioWinner,
        statBadge: `${getBeers(bioWinner)} birre`,
        accent: 'border-pink-400/50 bg-gradient-to-r from-pink-500/15 to-slate-900'
      });
    }

    return records;
  }, [activeLeague, clockTick, alboViewMode, selectedAlboMonth, currentMonthKey]);
  // =========================================================================
  // VISTA 1: LOGIN E REGISTRAZIONE
  // =========================================================================
  if (!currentUser) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-4">
        {toastMessage && (
          <div className="fixed top-4 z-[100] max-w-sm w-11/12 px-4 py-3 rounded-2xl bg-amber-950 border border-amber-400 text-amber-100 text-xs font-bold flex items-center gap-2 shadow-2xl">
            <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{toastMessage.text}</span>
          </div>
        )}

        <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl space-y-5">
          <div className="flex flex-col items-center text-center space-y-2">
            <SempreNoiLogo size="lg" />
            <h1 className="text-2xl font-black uppercase tracking-wider text-amber-400 pt-1">
              Sempre Noi
            </h1>
            <p className="text-xs text-slate-400">
              Campionato Ufficiale Fantabirra • Modalità F1
            </p>
          </div>

          <div className="grid grid-cols-2 bg-slate-950 p-1 rounded-2xl border border-slate-800">
            <button
              type="button"
              onClick={() => setAuthMode('login')}
              className={`py-2 rounded-xl text-xs font-black uppercase transition ${
                authMode === 'login' ? 'bg-amber-500 text-slate-950 shadow' : 'text-slate-400'
              }`}
            >
              Accedi
            </button>
            <button
              type="button"
              onClick={() => setAuthMode('register')}
              className={`py-2 rounded-xl text-xs font-black uppercase transition ${
                authMode === 'register' ? 'bg-amber-500 text-slate-950 shadow' : 'text-slate-400'
              }`}
            >
              Registrati
            </button>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Username</label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-500 absolute left-3 top-3" />
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={authUsername}
                  onChange={(e) => setAuthUsername(e.target.value)}
                  placeholder="Il tuo soprannome"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Password</label>
              <div className="relative">
                <Key className="w-4 h-4 text-slate-500 absolute left-3 top-3" />
                <input
                  type="password"
                  required
                  autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 accent-amber-500 rounded"
              />
              <span>Ricorda username e password per i prossimi accessi</span>
            </label>

            <button
              type="submit"
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black text-sm uppercase tracking-wider shadow-lg shadow-amber-500/20 transition flex items-center justify-center gap-2"
            >
              {authMode === 'login' ? 'Entra nella Home' : 'Crea Account e Gioca'}
              <ChevronRight className="w-4 h-4 stroke-[3]" />
            </button>
          </form>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VISTA 2: LISTA LEGHE ESTERNA (CON CESTINO ELIMINAZIONE)
  // =========================================================================
 if (!activeLeagueId || !activeLeague) {
    const userLeagues = leagues.filter(l => (l.members || []).some(m => m.id === currentUser.id));

    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center p-4 pb-12">
        {toastMessage && (
          <div className="fixed top-4 z-[100] max-w-sm w-11/12 px-4 py-3 rounded-2xl bg-emerald-950 border border-emerald-400 text-emerald-100 text-xs font-bold flex items-center gap-2 shadow-2xl">
            <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{toastMessage.text}</span>
          </div>
        )}

        <div className="w-full max-w-md space-y-6">
          <div className="flex items-center justify-between bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-lg">
            <div className="flex items-center gap-3">
              <SempreNoiLogo size="md" />
             <div>
             <span className="text-[11px] text-amber-400 font-bold uppercase block">Bevitore Ufficiale</span>
             <div className="flex items-center gap-2">
               <span className="text-base font-black text-white truncate max-w-[165px]">{currentUser.username}</span>
               <button
                 type="button"
                 onClick={handleOpenEditName}
                 className="p-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 border border-amber-400/40 text-amber-300 transition"
                 title="Cambia Nome"
               >
                 <Pencil className="w-3.5 h-3.5" />
               </button>
             </div>
           </div>
            </div>
            <button
              onClick={handleLogout}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-red-400 text-xs font-bold flex items-center gap-1.5 transition"
            >
              <LogOut className="w-4 h-4" /> Esci
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={() => setShowCreateLeagueModal(true)}
              className="p-4 rounded-2xl bg-gradient-to-br from-amber-500 to-amber-600 text-slate-950 font-black text-xs uppercase flex flex-col items-center justify-center gap-1.5 shadow-lg shadow-amber-500/20 transition"
            >
              <Plus className="w-6 h-6 stroke-[2.5]" />
              Crea una Lega
            </button>

            <button
              onClick={() => setShowJoinLeagueModal(true)}
              className="p-4 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-amber-500/40 text-amber-300 font-black text-xs uppercase flex flex-col items-center justify-center gap-1.5 shadow-lg transition"
            >
              <UserPlus className="w-6 h-6 text-amber-400" />
              Unisciti a una Lega
            </button>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-black uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                <Trophy className="w-4 h-4" /> Le Tue Leghe Attive
              </h2>
              <span className="text-xs text-slate-400 font-bold">{userLeagues.length} Leghe</span>
            </div>

            {userLeagues.length === 0 ? (
              <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 text-center space-y-3">
                <Beer className="w-9 h-9 text-amber-400/60 mx-auto" />
                <p className="text-xs text-slate-300 font-semibold">
                  Non sei ancora dentro nessuna lega!
                </p>
                <p className="text-[11px] text-slate-400">
                  Clicca su <strong>"Crea una Lega"</strong> oppure su <strong>"Unisciti a una Lega"</strong> inserendo il codice mandato dal tuo amico (es. <strong className="text-amber-400">SN-2026</strong>).
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {userLeagues.map(league => (
                  <div
                    key={league.id}
                    onClick={() => setActiveLeagueId(league.id)}
                    className="bg-slate-900 hover:bg-slate-800/90 border border-slate-800 hover:border-amber-500/50 rounded-2xl p-4 cursor-pointer transition shadow-lg flex items-center justify-between group"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-black text-white group-hover:text-amber-300 transition">
                          {league.name}
                        </h3>
                        <span className="text-[10px] font-mono bg-amber-500/15 text-amber-300 px-2 py-0.5 rounded-lg border border-amber-500/30 font-bold">
                          {league.id}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1 flex items-center gap-2">
                        <span>👥 {(league.members || []).length} Piloti</span>
                        <span>•</span>
                        <span>⏳ {(league.feed || []).length} in Sala VAR</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setLeagueToDelete(league);
                        }}
                        className="p-2 rounded-xl bg-slate-800 hover:bg-red-500/20 text-slate-400 hover:text-red-400 border border-transparent hover:border-red-500/40 transition"
                        title="Elimina Lega"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <ChevronRight className="w-5 h-5 text-slate-500 group-hover:text-amber-400 transition" />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* MODALE CONFERMA ELIMINAZIONE LEGA */}
        {leagueToDelete && (
          <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-slate-900 border border-red-500/50 rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl text-center">
              <div className="w-12 h-12 rounded-full bg-red-500/20 border border-red-500/40 flex items-center justify-center mx-auto">
                <Trash2 className="w-6 h-6 text-red-400" />
              </div>
              <h3 className="text-sm font-black uppercase text-red-400">Eliminare la Lega?</h3>
              <p className="text-xs text-slate-300">
                Stai per eliminare definitivamente la lega <strong className="text-white">"{leagueToDelete.name}" ({leagueToDelete.id})</strong> e tutta la sua classifica.
              </p>
              <div className="grid grid-cols-2 gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setLeagueToDelete(null)}
                  className="py-2.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold"
                >
                  Annulla
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteLeague}
                  className="py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase shadow-lg"
                >
                  Sì, Elimina
                </button>
              </div>
            </div>
          </div>
        )}
{/* MODALE CAMBIA NOME (HOME) */}
     {showEditNameModal && (
       <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
         <form onSubmit={handleUpdateUsername} className="bg-slate-900 border border-amber-500/40 rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl">
           <h3 className="text-sm font-black uppercase text-amber-400 flex items-center gap-1.5">
             <Pencil className="w-4 h-4" /> Cambia Soprannome
           </h3>
           <div>
             <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Nuovo Nome Bevitore</label>
             <input
               type="text"
               required
               maxLength={22}
               value={editNicknameValue}
               onChange={(e) => setEditNicknameValue(e.target.value)}
               placeholder="Es. Il Sindaco del 74"
               className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
             />
             <span className="text-[10px] text-slate-400 block mt-1">
               Punti, birre e litri rimarranno intatti!
             </span>
           </div>
           <div className="grid grid-cols-2 gap-2 pt-2">
             <button type="button" onClick={() => setShowEditNameModal(false)} className="py-2.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold">
               Annulla
             </button>
             <button type="submit" className="py-2.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-black uppercase">
               Salva Nome
             </button>
           </div>
         </form>
       </div>
     )}
        {/* MODALE CREA LEGA */}
        {showCreateLeagueModal && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <form onSubmit={handleCreateLeague} className="bg-slate-900 border border-amber-500/40 rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl">
              <h3 className="text-sm font-black uppercase text-amber-400">Fonda una Nuova Lega</h3>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Nome della Lega</label>
                <input
                  type="text"
                  required
                  value={newLeagueName}
                  onChange={(e) => setNewLeagueName(e.target.value)}
                  placeholder="Es. Sempre Noi GP"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2">
                <button type="button" onClick={() => setShowCreateLeagueModal(false)} className="py-2.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold">
                  Annulla
                </button>
                <button type="submit" className="py-2.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-black uppercase">
                  Crea Lega
                </button>
              </div>
            </form>
          </div>
        )}

        {/* MODALE UNISCITI CON CODICE */}
        {showJoinLeagueModal && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <form onSubmit={(e) => { e.preventDefault(); joinOrCreateSharedLeague(joinLeagueCode, joinLeagueCustomName); }} className="bg-slate-900 border border-amber-500/40 rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl">
              <h3 className="text-sm font-black uppercase text-amber-400">Entra nella Lega degli Amici</h3>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Codice Lega (Es. SN-2026)</label>
                <input
                  type="text"
                  required
                  value={joinLeagueCode}
                  onChange={(e) => setJoinLeagueCode(e.target.value)}
                  placeholder="Inserisci il codice (es. SN-4821)"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-sm text-white uppercase font-mono focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                  Nome della Lega (Opzionale)
                </label>
                <input
                  type="text"
                  value={joinLeagueCustomName}
                  onChange={(e) => setJoinLeagueCustomName(e.target.value)}
                  placeholder="Es. Fantabirra del Sabato"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2">
                <button type="button" onClick={() => setShowJoinLeagueModal(false)} className="py-2.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold">
                  Annulla
                </button>
                <button type="submit" className="py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black uppercase shadow-lg">
                  Entra in Lega
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // VISTA 3: DENTRO LA LEGA ATTIVA
  // =========================================================================
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center pb-24 font-sans select-none">
          {/* TOAST STANDARD */}
      {toastMessage && (
        <div className={`fixed top-4 z-[100] max-w-sm w-11/12 px-4 py-3 rounded-2xl shadow-2xl border flex items-center gap-3 ${
          toastMessage.type === 'danger' ? 'bg-red-950/95 border-red-500 text-red-100' :
          toastMessage.type === 'warning' ? 'bg-amber-950/95 border-amber-400 text-amber-100' :
          'bg-emerald-950/95 border-emerald-400 text-emerald-100'
        }`}>
          <Sparkles className="w-5 h-5 text-amber-400 shrink-0" />
          <p className="text-xs font-semibold">{toastMessage.text}</p>
        </div>
      )}

      {/* POPUP NOTIFICA LIVE SKY SPORT 24 */}
      {breakingNewsAlert && !personalDisclaimer && (
        <div className="fixed top-16 z-[95] max-w-md w-11/12 bg-slate-950 border-2 border-amber-400 rounded-2xl shadow-2xl overflow-hidden animate-bounce">
          <div className="bg-gradient-to-r from-red-600 via-amber-500 to-amber-400 px-3 py-1 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-white animate-ping" />
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-950">
                ULTIM'ORA • GAZZETTA DEL SEMPRE NOI
              </span>
            </div>
            <button
              type="button"
              onClick={() => setBreakingNewsAlert(null)}
              className="text-[10px] font-black text-slate-950 uppercase px-1"
            >
              ✕
            </button>
          </div>
          <div
            onClick={handleOpenGazzetta}
            className="p-3 flex items-center gap-3 cursor-pointer"
          >
            <span className="text-2xl shrink-0">{breakingNewsAlert.icon}</span>
            <div className="min-w-0">
              <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded ${breakingNewsAlert.badgeColor}`}>
                {breakingNewsAlert.category}
              </span>
              <p className="text-xs font-bold text-white mt-1 leading-snug">
                {breakingNewsAlert.text}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* POPUP DISCLAIMER PERSONALE (1ª, 2ª E 3ª BIRRA) */}
      {personalDisclaimer && (
        <div className="fixed inset-0 z-[110] bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className={`bg-gradient-to-b ${personalDisclaimer.theme} border-2 rounded-3xl max-w-sm w-full p-6 text-center space-y-4 shadow-2xl`}>
            <span className="text-[10px] font-black uppercase tracking-widest bg-slate-950/80 border border-white/15 px-3 py-1 rounded-full inline-block">
              {personalDisclaimer.badge}
            </span>
            <div className="text-6xl py-2 drop-shadow-lg">
              {personalDisclaimer.emoji}
            </div>
            <h2 className="text-xl font-black uppercase text-white tracking-wide">
              {personalDisclaimer.title}
            </h2>
            <p className="text-xs text-slate-200 leading-relaxed font-semibold">
              {personalDisclaimer.message}
            </p>
            <button
              type="button"
              onClick={() => setPersonalDisclaimer(null)}
              className="w-full py-3.5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs uppercase tracking-wider shadow-lg transition"
            >
              {personalDisclaimer.buttonText}
            </button>
          </div>
        </div>
      )}

      <div className="w-full max-w-md min-h-screen bg-slate-900/70 border-x border-slate-800 flex flex-col justify-between shadow-2xl">
        
        {/* HEADER LEGA: REGOLE AL POSTO DEL CESTINO IN ALTO A DESTRA */}
        <header className="sticky top-0 z-30 bg-slate-950/95 backdrop-blur-md border-b border-amber-500/25 px-3.5 py-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setActiveLeagueId(null)}
                className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-amber-400"
                title="Torna alle Leghe"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div onClick={handleSecretLogoTap} className="cursor-pointer relative">
             <SempreNoiLogo size="sm" />
             {isGodMode && (
               <span className="absolute -bottom-1 -right-1 bg-amber-400 text-slate-950 text-[8px] font-black px-1 rounded-full border border-slate-950 shadow">
                 ⚡GOD
               </span>
             )}
           </div>
              <div className="min-w-0">
                <h1 className="text-sm font-black text-white leading-tight truncate">{activeLeague.name}</h1>
                <span className="text-[10px] text-amber-400 font-bold block">
                  {(activeLeague.members || []).length} Piloti • F1 Mode
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {/* Pulsante Gazzetta del Sempre Noi */}
              <button
                type="button"
                onClick={handleOpenGazzetta}
                className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-amber-500/40 text-amber-400 relative transition"
                title="Apri la Gazzetta del Sempre Noi"
              >
                <Newspaper className="w-4 h-4" />
                {hasUnreadGazzetta && (
                  <span className="w-2 h-2 rounded-full bg-red-500 absolute top-1 right-1 animate-pulse" />
                )}
              </button>

              {/* Selettore Bicchiere Avatar */}
              <button
                onClick={() => setShowGlassPicker(!showGlassPicker)}
                className={`px-2 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border text-xs font-bold flex items-center gap-1.5 transition ${
                  myCrushedCanActive ? 'border-red-500/60 text-red-300' : 'border-slate-700 text-amber-300'
                }`}
                title="Cambia la tua birra e bicchiere avatar"
              >
                <BeerGlassAvatar type={currentUser.glassType || 'weiss'} size="sm" crushed={myCrushedCanActive} />
                <span className="text-[10px] uppercase font-black tracking-tight">
                  {myCrushedCanActive ? '🥫 24h' : currentGlassObj.shortName}
                </span>
              </button>

              {/* PULSANTE REGOLE IN ALTO A DESTRA */}
              <button
                type="button"
                onClick={() => setShowRulesModal(true)}
                className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-amber-500/40 text-amber-300 hover:text-amber-400 transition"
                title="Regolamento Ufficiale"
              >
                <BookOpen className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Barra Invito Rapido: Codice + Link Diretto */}
          <div className="flex items-center justify-between bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5">
            <div className="text-[11px]">
              <span className="text-slate-400">Codice Invito: </span>
              <span className="font-mono font-black text-amber-400">{activeLeague.id}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => handleCopyInvite(activeLeague, 'code')}
                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-slate-200 flex items-center gap-1"
              >
                <Copy className="w-3 h-3 text-amber-400" />
                {copiedType === 'code' ? 'Copiato!' : 'Codice'}
              </button>
              <button
                onClick={() => handleCopyInvite(activeLeague, 'link')}
                className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-[10px] font-black text-amber-300 flex items-center gap-1"
              >
                <Share2 className="w-3 h-3" />
                {copiedType === 'link' ? 'Link Copiato!' : 'Link Invito'}
              </button>
            </div>
          </div>

         {/* BARRA PROFILO PERSONALE (SOSTITUISCE IL BANNER GAZZETTA FISSO) */}
          {myMemberProfile && (
            <div
              onClick={() => setInspectedMemberId(myMemberProfile.id)}
              className="bg-gradient-to-r from-slate-900 via-slate-900 to-amber-950/30 hover:bg-slate-800/90 border border-amber-500/40 rounded-xl p-2.5 cursor-pointer transition shadow-md space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[9px] font-black uppercase bg-amber-500/20 text-amber-300 border border-amber-400/30 px-1.5 py-0.5 rounded">
                    TU
                  </span>
                  <span className="text-xs font-black text-white truncate">
                    {myMemberProfile.name}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenEditName();
                    }}
                    className="p-1 rounded-lg bg-slate-800 hover:bg-amber-500/20 text-amber-400 border border-slate-700 hover:border-amber-400/50 transition shrink-0"
                    title="Cambia il tuo soprannome"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                </div>

                {/* Tappi d'Oro in alto a destra nella barra profilo */}
                <div className="flex items-center gap-1 bg-slate-950 border border-amber-400/50 px-2 py-0.5 rounded-full shrink-0">
                  <span className="text-xs leading-none">🪙</span>
                  <span className="text-[10px] font-black text-amber-300">
                    {myMemberProfile.goldCaps || 0} Tappi d'Oro
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-slate-800/80 text-[10px]">
                <div className="flex items-center gap-3 font-bold text-slate-300">
                  <span>🍺 <strong className="text-white">{myMemberProfile.beers || 0}</strong> birre</span>
                  <span>⛽ <strong className="text-emerald-400">{(myMemberProfile.liters ?? ((myMemberProfile.beers || 0) * 0.5)).toFixed(1)}L</strong></span>
                  <span>🎒 <strong className="text-amber-300">{(myMemberProfile.ownedItems || []).length}</strong> averi</span>
                </div>
                <span className="text-[9px] font-black uppercase text-amber-400 flex items-center gap-0.5">
                  Bollettino ▸
                </span>
              </div>
            </div>
          )} 

         {/* SELETTORE A 8 BICCHIERI */}
          {showGlassPicker && (
            <div className="pt-2 border-t border-slate-800 space-y-2">
              <span className="text-[10px] uppercase font-black text-amber-400 block">
                {myCrushedCanActive
                  ? '⚠️ Penitenza Passaporto Rumeno attiva (Lattina Ammaccata per 24h):'
                  : 'Scegli la tua Birra e Bicchiere Ufficiale:'}
              </span>
              <div className="grid grid-cols-4 gap-1.5">
                {BEER_GLASS_TYPES.map(g => (
                  <button
                    key={g.id}
                    onClick={() => {
                      const updated = { ...currentUser, glassType: g.id };
                      setCurrentUser(updated);
                      setAccounts(prev => prev.map(a => a.id === currentUser.id ? updated : a));

                     const isMatch = (m) => m.id === currentUser.id || m.name?.toLowerCase() === currentUser.username?.toLowerCase();
                      leagues.filter(l => (l.members || []).some(isMatch)).forEach(l => {
                        updateLeagueSafelyOnCloud(l.id, (freshLeague) => ({
                          ...freshLeague,
                          members: (freshLeague.members || []).map(m => isMatch(m) ? { ...m, glassType: g.id } : m),
                          feed: (freshLeague.feed || []).map(item => (item.playerId === currentUser.id || item.playerName?.toLowerCase() === currentUser.username?.toLowerCase()) ? { ...item, glassType: g.id } : item)
                        }));
                      });

                      setShowGlassPicker(false);
                      showToast(`🍺 Immagine profilo aggiornata: ${g.shortName}!`, 'success');
                    }}
                    className={`p-1.5 rounded-xl border flex flex-col items-center transition ${
                      currentUser.glassType === g.id 
                        ? 'bg-amber-500/20 border-amber-400 shadow-md shadow-amber-500/10' 
                        : 'bg-slate-900 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <BeerGlassAvatar type={g.id} size="sm" />
                    <span className="text-[9px] font-black text-white mt-1 truncate w-full text-center">
                      {g.shortName}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {isChristmasSeason() && <ChristmasLightsGarland />}
        </header>

        {/* CONTENUTO CENTRALE */}
        <main className="flex-1 p-4 space-y-5">
          
          {/* TAB 1: CLASSIFICA FORMULA 1 (CON EFFETTI LIVE ON FIRE E COMETA INARRESTABILE) */}
          {activeTab === 'classifica' && (
            <div className="space-y-4">
              {/* CSS Animazioni Fiamme e Scia di Cometa */}
              <style>{`
                @keyframes snFlameDance {
                  0%, 100% { transform: scaleY(1) translateY(0px); opacity: 0.9; }
                  50% { transform: scaleY(1.14) translateY(-2px); opacity: 1; }
                }
                @keyframes snSparkRise {
                  0% { transform: translateY(4px) scale(0.7); opacity: 0; }
                  50% { opacity: 1; }
                  100% { transform: translateY(-7px) scale(1.2); opacity: 0; }
                }
                @keyframes snOrbitSpin {
                  0% { transform: rotate(0deg); }
                  100% { transform: rotate(360deg); }
                }
                @keyframes snTwinkle {
                  0%, 100% { transform: scale(0.75); opacity: 0.5; }
                  50% { transform: scale(1.25); opacity: 1; }
                }
                @keyframes snCometSweep {
                  0% { transform: translateX(-110%) skewX(-18deg); }
                  100% { transform: translateX(220%) skewX(-18deg); }
                }
        .sn-flame-a { animation: snFlameDance 0.55s infinite ease-in-out; transform-origin: center; }
                .sn-flame-b { animation: snFlameDance 0.75s infinite ease-in-out 0.18s; transform-origin: center; }
                .sn-flame-c { animation: snFlameDance 0.42s infinite ease-in-out 0.32s; transform-origin: center; }
                .sn-spark-1 { animation: snSparkRise 1.1s infinite ease-out; }
                .sn-spark-2 { animation: snSparkRise 1.4s infinite ease-out 0.35s; }
                .sn-comet-orbit { animation: snOrbitSpin 3.4s infinite linear; transform-origin: 32px 32px; }
                .sn-star-twinkle { animation: snTwinkle 1.1s infinite ease-in-out; transform-box: fill-box; transform-origin: center; }
                .sn-comet-row-beam { animation: snCometSweep 2.6s infinite linear; }
              `}</style>

              <div className="bg-gradient-to-br from-slate-800 to-slate-950 rounded-2xl p-3.5 border border-amber-500/30 shadow-xl">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-black uppercase text-amber-400 flex items-center gap-1">
                    <Flag className="w-3.5 h-3.5" /> Podio Gran Premio ({sortedMembers.length} Piloti)
                  </span>
                  <span className="text-[9px] text-slate-400 font-bold">
                    Tocca un bevitore per la scheda ▸
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5 items-end text-center pt-3.5">
                  {sortedMembers[1] && (
                    <div
                      onClick={() => setInspectedMemberId(sortedMembers[1].id)}
                      className="relative bg-slate-900/90 hover:bg-slate-800 border border-slate-700 rounded-xl p-2 flex flex-col items-center cursor-pointer transition active:scale-95"
                    >
                      {isChristmasSeason() && <PodiumSnowCap />}
                      <span className="text-[9px] font-black bg-slate-300 text-slate-950 px-1.5 rounded mb-1.5">P2</span>
                      <BeerGlassAvatar
                        type={sortedMembers[1].glassType}
                        size="sm"
                        crushed={isCrushedCanActive(sortedMembers[1])}
                        streakLevel={getMemberStreakLevel(sortedMembers[1], clockTick)}
                        lastDrinkAtMs={sortedMembers[1].lastDrinkAtMs}
                        beers={sortedMembers[1].beers}
                      />
                      <span className="text-xs font-bold text-white truncate max-w-full mt-1.5">{sortedMembers[1].name}</span>
                      <span className="text-xs font-black text-amber-400">{sortedMembers[1].points} pt</span>
                    </div>
                  )}
                  {sortedMembers[0] && (
                    <div
                      onClick={() => setInspectedMemberId(sortedMembers[0].id)}
                      className="relative bg-amber-500/15 hover:bg-amber-500/25 border-2 border-amber-400 rounded-xl p-2.5 flex flex-col items-center -translate-y-1 shadow-lg cursor-pointer transition active:scale-95"
                    >
                      {isChristmasSeason() && <PodiumSnowCap />}
                      <span className="text-[9px] font-black bg-amber-400 text-slate-950 px-2 rounded mb-1.5">LEADER</span>
                      <BeerGlassAvatar
                        type={sortedMembers[0].glassType}
                        size="md"
                        crushed={isCrushedCanActive(sortedMembers[0])}
                        streakLevel={getMemberStreakLevel(sortedMembers[0], clockTick)}
                        lastDrinkAtMs={sortedMembers[0].lastDrinkAtMs}
                        beers={sortedMembers[0].beers}
                      />
                      <span className="text-xs font-black text-white truncate max-w-full mt-1.5">{sortedMembers[0].name}</span>
                      <span className="text-sm font-black text-amber-300">{sortedMembers[0].points} pt</span>
                    </div>
                  )}
                  {sortedMembers[2] && (
                    <div
                      onClick={() => setInspectedMemberId(sortedMembers[2].id)}
                      className="relative bg-slate-900/90 hover:bg-slate-800 border border-amber-700/50 rounded-xl p-2 flex flex-col items-center cursor-pointer transition active:scale-95"
                    >
                      {isChristmasSeason() && <PodiumSnowCap />}
                      <span className="text-[9px] font-black bg-amber-700 text-white px-1.5 rounded mb-1.5">P3</span>
                      <BeerGlassAvatar
                        type={sortedMembers[2].glassType}
                        size="sm"
                        crushed={isCrushedCanActive(sortedMembers[2])}
                        streakLevel={getMemberStreakLevel(sortedMembers[2], clockTick)}
                        lastDrinkAtMs={sortedMembers[2].lastDrinkAtMs}
                        beers={sortedMembers[2].beers}
                      />
                      <span className="text-xs font-bold text-white truncate max-w-full mt-1.5">{sortedMembers[2].name}</span>
                      <span className="text-xs font-black text-amber-500">{sortedMembers[2].points} pt</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-lg">
                <div className="px-3.5 py-2.5 bg-slate-800/70 border-b border-slate-800 flex justify-between text-[10px] font-black text-slate-400 uppercase">
                  <span>Pos / Bevitore (Tocca per aprire)</span>
                  <span>Distacco F1 / Totale</span>
                </div>
                <div className="divide-y divide-slate-800">
                  {sortedMembers.map((member, idx) => {
                    const isLeader = idx === 0;
                    const gap = isLeader ? 'POLE' : `-${(leaderPoints - member.points).toFixed(1)} pt`;
                    const isMe = member.id === currentUser.id;
                    const hasCanPenalty = isCrushedCanActive(member);
                    const streakCount = getActiveSessionStreak(member, clockTick);
                    const streakLevel = getMemberStreakLevel(member, clockTick);
                    const benchDays = getBenchDays(member, clockTick);

                    const rowBgClass = streakLevel === 'comet'
                      ? 'bg-gradient-to-r from-indigo-950/90 via-purple-900/55 to-cyan-950/80 border-l-4 border-l-cyan-300'
                      : streakLevel === 'fire'
                      ? 'bg-gradient-to-r from-orange-950/65 via-red-950/40 to-slate-900 border-l-4 border-l-orange-500'
                      : streakLevel === 'bench'
                      ? 'bg-slate-950/85 border-l-4 border-l-slate-600 opacity-85'
                      : isMe
                      ? 'bg-amber-500/10'
                      : '';

                    const nameColorClass = streakLevel === 'comet'
                      ? 'text-transparent bg-clip-text bg-gradient-to-r from-cyan-200 via-white to-amber-300 font-black drop-shadow'
                      : streakLevel === 'fire'
                      ? 'text-transparent bg-clip-text bg-gradient-to-r from-yellow-300 via-orange-400 to-red-400 font-black'
                      : streakLevel === 'bench'
                      ? 'text-slate-400 font-bold'
                      : isMe
                      ? 'text-amber-300 font-bold'
                      : 'text-white font-bold';

                    return (
                      <div
                        key={member.id}
                        onClick={() => setInspectedMemberId(member.id)}
                        className={`px-3 py-3 flex items-center justify-between cursor-pointer hover:bg-slate-800/60 transition relative overflow-hidden ${rowBgClass}`}
                      >
                        {/* Scia luminosa di Cometa che attraversa la riga (5+ birre) */}
                        {streakLevel === 'comet' && (
                          <div className="pointer-events-none absolute inset-0 overflow-hidden">
                            <div className="sn-comet-row-beam w-1/2 h-full bg-gradient-to-r from-transparent via-cyan-300/25 to-transparent" />
                          </div>
                        )}

                        <div className="flex items-center gap-3 relative z-10">
                          <span className={`w-5 text-center text-xs font-black ${isLeader ? 'text-amber-400' : 'text-slate-500'}`}>
                            {idx + 1}
                          </span>
                          <BeerGlassAvatar
                            type={member.glassType}
                            size="sm"
                            crushed={hasCanPenalty}
                            streakLevel={streakLevel}
                            lastDrinkAtMs={member.lastDrinkAtMs}
                            beers={member.beers}
                          />
                          <div className="text-left">
                            <div className="flex items-center justify-start gap-1.5 flex-wrap">
                              <span className={`text-xs ${nameColorClass}`}>
                                {member.name}
                              </span>

                              {/* Targhetta ON FIRE (3ª e 4ª Birra) */}
                              {streakLevel === 'fire' && (
                                <span className="px-1.5 py-0.5 bg-gradient-to-r from-orange-500 to-red-600 text-white rounded-full text-[8px] font-black uppercase tracking-wider shadow animate-pulse">
                                  🔥 ON FIRE ({streakCount})
                                </span>
                              )}

                              {/* Targhetta INARRESTABILE (5+ Birre) */}
                              {streakLevel === 'comet' && (
                                <span className="px-2 py-0.5 bg-gradient-to-r from-cyan-400 via-purple-500 to-amber-400 text-slate-950 rounded-full text-[8px] font-black uppercase tracking-wider shadow-md animate-pulse">
                                  ☄️ INARRESTABILE ({streakCount})
                                </span>
                              )}

                              {/* Targhetta PANCHINARO (5+ giorni a secco o 0 birre) */}
                              {streakLevel === 'bench' && (
                                <span className="px-2 py-0.5 bg-slate-800 border border-slate-600 text-slate-300 rounded-full text-[8px] font-black uppercase tracking-wider shadow-sm">
                                  🪑 PANCHINARO ({!member.lastDrinkAtMs && (member.beers || 0) === 0 ? 'A SECCO' : `${benchDays}g`})
                                </span>
                              )}

                              {hasCanPenalty && (
                                <span className="px-1.5 py-0.2 bg-red-500/20 border border-red-500/50 text-red-300 rounded text-[9px] font-black">
                                  🥫 24h
                                </span>
                              )}
                              {member.captainActive && (
                                <span className="px-1.5 py-0.2 bg-purple-500/20 border border-purple-400 text-purple-300 rounded text-[9px] font-black">
                                  👑 CAP {member.captainBeers || 0}/4 ({formatCaptainTimeLeft(member.captainExpiresAtMs, clockTick)})
                                </span>
                              )}
                              {member.yellowCards > 0 && (
                                <span className="px-1 bg-yellow-400 text-slate-950 rounded-sm text-[9px] font-black">
                                  {member.yellowCards}
                                </span>
                              )}
                              {member.redCards > 0 && (
                                <span className="px-1 bg-red-600 text-white rounded-sm text-[9px] font-black">
                                  {member.redCards}
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] text-slate-400 block mt-0.5">
                              {member.beers} birre • {(member.liters ?? (member.beers * 0.5)).toFixed(1)}L
                              {member.captainActive && (member.captainVaultPoints || 0) > 0 ? ` • Cassaforte CAP: +${member.captainVaultPoints} pt` : ''}
                            </span>
                          </div>
                        </div>
                        <div className="text-right relative z-10">
                          <div className="text-sm font-black text-amber-400">{member.points} pt</div>
                          <div className={`text-[9px] font-extrabold px-1.5 rounded inline-block ${isLeader ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'}`}>
                            {gap}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
          {/* TAB 2: STAPPA! (CON CAPITANO 4h, MAX 4 BIRRE x2 E MALUS -20 PT) */}
          {activeTab === 'stappa' && (
            <form onSubmit={handleAddBeer} className="space-y-4">
              {/* RIEPILOGO PUNTI LIVE */}
              <div className="bg-gradient-to-r from-amber-500/20 to-slate-900 border border-amber-500/40 rounded-2xl p-3.5 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-black uppercase text-amber-400 block">
                    {calculatedDrink.eligibleForCaptainDouble
                      ? `👑 Birra Capitano (${calculatedDrink.nextCaptainSlot}/4) • Punti Doppi`
                      : 'Punti in Palio (Dopo 2 Conferme)'}
                  </span>
                  <h2 className="text-[11px] font-bold text-white mt-0.5">
                    {stappaCategory === 'vino_drink' ? (
                      <>
                        {calculatedDrink.base}pt
                        {bonusSempreNoi ? ' × 1.3' : ''}
                        {calculatedDrink.gocciaBonus > 0 ? ' + 3pt' : ''}
                        {calculatedDrink.rainBonus > 0 ? ' + 2pt' : ''}
                        {calculatedDrink.eligibleForCaptainDouble ? ' × 2 (CAP)' : ''}
                      </>
                    ) : (
                      <>
                        (({calculatedDrink.base}pt × {calculatedDrink.mult})
                        {calculatedDrink.qualityBonus >= 0 ? ` + ${calculatedDrink.qualityBonus}pt` : ` - ${Math.abs(calculatedDrink.qualityBonus)}pt`}
                        {calculatedDrink.typeBonus > 0 ? ` + ${calculatedDrink.typeBonus}pt` : ''})
                        {bonusSempreNoi ? ' × 1.3' : ''}
                        {calculatedDrink.gocciaBonus > 0 ? ' + 3pt' : ''}
                        {calculatedDrink.rainBonus > 0 ? ' + 2pt' : ''}
                        {calculatedDrink.eligibleForCaptainDouble ? ' × 2 (CAP)' : ''}
                      </>
                    )}
                  </h2>
                </div>
                <div className="bg-slate-950 px-3 py-1.5 rounded-xl border border-amber-400/40 text-right">
                  <span className={`text-xl font-black ${calculatedDrink.total < 0 ? 'text-red-400' : 'text-amber-400'}`}>
                    {calculatedDrink.total >= 0 ? `+${calculatedDrink.total}` : calculatedDrink.total}
                  </span>
                  <span className="text-[9px] block text-slate-400 font-bold uppercase">Punti</span>
                </div>
              </div>

              {/* PANNELLO CAPITANO */}
              <div className={`p-3.5 rounded-2xl border transition space-y-2.5 ${
                myMemberProfile?.captainActive 
                  ? 'bg-purple-950/60 border-purple-400 text-white shadow-lg shadow-purple-500/10' 
                  : 'bg-slate-900 border-slate-800 text-slate-300'
              }`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Crown className={`w-5 h-5 shrink-0 ${myMemberProfile?.captainActive ? 'text-amber-400' : 'text-purple-400'}`} />
                    <div>
                      <span className="text-xs font-black uppercase text-white block">
                        Il "Capitano" della Serata (Timer 4 ore • Max 4 Birre x2)
                      </span>
                      <span className="text-[10px] text-slate-300 block leading-snug mt-0.5">
                        Scade in automatico dopo <strong>4 ore</strong>. Le tue prime <strong>4 birre</strong> valgono <strong>Punti Doppi (x2)</strong> e vengono accreditate solo allo scadere delle 4h se tutte e 4 sono confermate dal VAR. Se fallisci: <strong>0 punti per le birre e Malus di -20 pt</strong>!
                      </span>
                    </div>
                  </div>
                </div>

                {myMemberProfile?.captainActive ? (
                  <div className="space-y-2.5 pt-2 border-t border-purple-500/30">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-purple-200 flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-amber-400" />
                        Scadenza automatica:
                      </span>
                      <span className="font-mono font-black text-amber-300 bg-slate-950 px-2 py-0.5 rounded border border-purple-400/40">
                        {formatCaptainTimeLeft(myMemberProfile.captainExpiresAtMs, clockTick)}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 bg-slate-950/80 p-2.5 rounded-xl border border-purple-500/30 text-center">
                      <div>
                        <span className="text-[9px] uppercase text-slate-400 font-bold block">Confermate dal VAR</span>
                        <span className={`text-sm font-black ${(myMemberProfile.captainBeers || 0) >= 4 ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {myMemberProfile.captainBeers || 0} / 4 Birre
                        </span>
                      </div>
                      <div>
                        <span className="text-[9px] uppercase text-slate-400 font-bold block">Cassaforte (Sblocco a 4h)</span>
                        <span className="text-sm font-black text-purple-300">
                          +{myMemberProfile.captainVaultPoints || 0} pt
                        </span>
                      </div>
                    </div>

                    <div className="w-full h-2 bg-slate-950 rounded-full overflow-hidden">
                      <div 
                        className={`h-full transition-all ${
                          (myMemberProfile.captainBeers || 0) >= 4 ? 'bg-emerald-400' : 'bg-amber-400'
                        }`}
                        style={{ width: `${Math.min(100, ((myMemberProfile.captainBeers || 0) / 4) * 100)}%` }}
                      />
                    </div>

                    {(myMemberProfile.captainBeersSubmitted || 0) >= 4 ? (
                      <div className="p-2 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-[10px] text-emerald-200 font-bold text-center">
                        ✅ Hai già stappato le 4 birre del Capitano! Eventuali birre successive in queste 4h avranno punteggio normale (x1).
                      </div>
                    ) : (
                      <div className="p-2 rounded-xl bg-slate-950/70 border border-purple-500/30 text-[10px] text-purple-200 font-semibold text-center">
                        Slot raddoppio utilizzati: <strong>{myMemberProfile.captainBeersSubmitted || 0}/4</strong> • Alla fine delle 4h il sistema assegnerà in automatico i punti o il malus di -20 pt!
                      </div>
                    )}
                  </div>
                ) : hasUsedCaptainThisWeek ? (
                  <div className="w-full py-2.5 px-3 rounded-xl bg-slate-950 border border-slate-800 text-slate-500 text-[11px] font-black uppercase flex items-center justify-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" /> Bonus Capitano già utilizzato questa settimana
                  </div>
                ) : !captainWindowStatus.isOpen ? (
                  <div className="w-full py-2.5 px-3 rounded-xl bg-red-950/30 border border-red-500/30 text-red-300 text-[10px] font-bold flex items-center justify-center gap-1.5 text-center">
                    <XCircle className="w-4 h-4 text-red-400 shrink-0" />
                    <span>{captainWindowStatus.reason}</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleActivateCaptain}
                    className="w-full py-2.5 rounded-xl text-xs font-black uppercase bg-purple-600 hover:bg-purple-500 text-white shadow-md transition"
                  >
                    👑 Attiva "Capitano della Serata" (4 ore • 4 Birre x2)
                  </button>
                )}
              </div>
{/* 🎰 CABINATO SLOT MACHINE: IMPREVISTO SETTIMANALE */}
              {(() => {
                const rawMission = myMemberProfile?.activeMission;
                const activeM = rawMission && (rawMission.status === 'active' || myMemberProfile?.missionWeekUsed === currentWeekKey)
                  ? rawMission
                  : null;
                const missionDef = activeM ? WEEKLY_MISSIONS.find(x => x.id === activeM.id) : null;
                const progressUploaded = (activeM && missionDef)
                  ? evaluateMissionProgress(activeM.id, activeM.logs || [], false)
                  : { completed: false, progressText: '' };
                const progressApproved = (activeM && missionDef)
                  ? evaluateMissionProgress(activeM.id, activeM.logs || [], true)
                  : { completed: false, progressText: '' };
                const isWaitingVarConfirm = Boolean(
                  activeM?.status === 'active' && progressUploaded.completed && !progressApproved.completed
                );
                const previewMission = WEEKLY_MISSIONS[slotPreviewIdx % WEEKLY_MISSIONS.length];

                return (
                  <div className="p-3.5 rounded-2xl border-2 border-amber-500/40 bg-gradient-to-b from-slate-900 via-slate-950 to-amber-950/20 shadow-xl space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xl leading-none">🎰</span>
                        <div>
                          <span className="text-xs font-black uppercase text-amber-400 block tracking-wide">
                            Slot Imprevisti della Settimana
                          </span>
                          <span className="text-[10px] text-slate-300 block">
                            1 estrazione a settimana • Se peschi e fallisci: <strong className="text-red-400">-2 pt</strong>!
                          </span>
                        </div>
                      </div>
                      <span className="text-[9px] font-mono font-black uppercase px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/40 shrink-0">
                        10 Sfide
                      </span>
                    </div>

                    {/* RULLI IN MOVIMENTO DURANTE L'ESTRAZIONE */}
                    {isSpinningSlot ? (
                      <div className="p-4 rounded-2xl bg-slate-950 border-2 border-amber-400 text-center space-y-2 shadow-[0_0_25px_rgba(251,191,36,0.4)] animate-pulse">
                        <div className="grid grid-cols-3 gap-2 items-center bg-slate-900 p-2.5 rounded-xl border border-amber-500/40">
                          <div className="text-2xl">{WEEKLY_MISSIONS[(slotPreviewIdx + 9) % 10].icon}</div>
                          <div className="text-3xl scale-110 bg-amber-500/20 py-1 rounded-lg border border-amber-400">
                            {previewMission.icon}
                          </div>
                          <div className="text-2xl">{WEEKLY_MISSIONS[(slotPreviewIdx + 1) % 10].icon}</div>
                        </div>
                        <span className="text-xs font-black uppercase text-amber-300 block tracking-wider">
                          🎲 {previewMission.title}...
                        </span>
                        <span className="text-[10px] text-slate-400 block">
                          I rulli del 74 stanno girando!
                        </span>
                      </div>
                    ) : activeM && missionDef ? (
                      /* MISSIONE ESTRATTA (ATTIVA, IN ATTESA VAR, COMPLETATA O FALLITA) */
                      <div className={`p-3 rounded-xl border space-y-2 ${
                        activeM.status === 'completed'
                          ? 'bg-emerald-950/50 border-emerald-400'
                          : activeM.status === 'failed'
                          ? 'bg-red-950/50 border-red-500'
                          : isWaitingVarConfirm
                          ? 'bg-sky-950/50 border-sky-400'
                          : 'bg-slate-950 border-amber-400/60'
                      }`}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-2xl">{missionDef.icon}</span>
                            <div>
                              <span className="text-xs font-black uppercase text-white block">
                                {missionDef.title}
                              </span>
                              <span className="text-[10px] font-black text-amber-300">
                                Premio: {missionDef.badgeLabel}
                              </span>
                            </div>
                          </div>
                          <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded shrink-0 ${
                            activeM.status === 'completed'
                              ? 'bg-emerald-400 text-slate-950'
                              : activeM.status === 'failed'
                              ? 'bg-red-600 text-white'
                              : isWaitingVarConfirm
                              ? 'bg-sky-400 text-slate-950 animate-pulse'
                              : 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                          }`}>
                            {activeM.status === 'completed'
                              ? '✅ Completata'
                              : activeM.status === 'failed'
                              ? '❌ Fallita (-2 pt)'
                              : isWaitingVarConfirm
                              ? '🖥️ In Attesa VAR'
                              : `⏳ ${formatMissionTimeLeft(activeM.expiresAtMs, clockTick)}`}
                          </span>
                        </div>

                        <p className="text-[11px] text-slate-200 leading-snug">
                          {missionDef.desc}
                        </p>

                        <div className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-between text-[10px]">
                          <span className="text-slate-400 font-bold">Stato Sfida:</span>
                          <span className={`font-black ${isWaitingVarConfirm ? 'text-sky-300' : 'text-amber-300'}`}>
                            {isWaitingVarConfirm
                              ? '🎯 Tempo centrato! Attesa 2/2 Sala VAR'
                              : progressUploaded.progressText}
                          </span>
                        </div>
                      </div>
                    ) : (
                      /* PULSANTE GIRA LA SLOT */
                      <button
                        type="button"
                        onClick={() => handleSpinMission()}
                        className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider shadow-lg flex items-center justify-center gap-2 transition active:scale-95"
                      >
                        <span>🎰 Gira la Slot degli Imprevisti</span>
                      </button>
                    )}

                    {/* COMANDI SPECIALI GOD MODE PER TESTARE O RIGIRARE LA SLOT */}
                    {isGodMode && (
                      <div className="pt-2 border-t border-amber-500/30 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[9px] font-black uppercase text-amber-400">
                            ⚡ Console Slot God Mode
                          </span>
                          <button
                            type="button"
                            onClick={handleGodResetMission}
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 text-[9px] font-black uppercase border border-amber-400/40"
                          >
                            🔄 Reset / Rigira Slot
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {WEEKLY_MISSIONS.map(mItem => (
                            <button
                              key={mItem.id}
                              type="button"
                              onClick={() => handleSpinMission(mItem.id)}
                              className={`px-2 py-1 rounded-lg text-[9px] font-bold border transition ${
                                activeM?.id === mItem.id
                                  ? 'bg-amber-400 text-slate-950 border-white font-black'
                                  : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-amber-400/50'
                              }`}
                            >
                              {mItem.icon} {mItem.title}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
              {/* SELETTORE CATEGORIA: BIRRA vs VINO & DRINK */}
              <div className="grid grid-cols-2 gap-1.5 bg-slate-950 p-1.5 rounded-2xl border border-slate-800 shadow-inner">
                <button
                  type="button"
                  onClick={() => setStappaCategory('birra')}
                  className={`py-2.5 rounded-xl text-xs font-black uppercase flex items-center justify-center gap-1.5 transition ${
                    stappaCategory === 'birra'
                      ? 'bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 shadow-md'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <span>🍺</span>
                  <span>Birra</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStappaCategory('vino_drink')}
                  className={`py-2.5 rounded-xl text-xs font-black uppercase flex items-center justify-center gap-1.5 transition ${
                    stappaCategory === 'vino_drink'
                      ? 'bg-gradient-to-r from-rose-500 via-pink-500 to-amber-500 text-white shadow-md'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <span>🍷🍹</span>
                  <span>Vino & Drink</span>
                </button>
              </div>

              {/* Nome Birra / Calice / Cocktail */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3">
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                  {stappaCategory === 'vino_drink' ? 'Nome del Vino o del Drink (Opzionale)' : 'Nome o Stile della Birra'}
                </label>
                <input
                  type="text"
                  value={beerTitle}
                  onChange={(e) => setBeerTitle(e.target.value)}
                  placeholder={stappaCategory === 'vino_drink' ? 'Es. Chianti, Vermentino, Spritz, Negroni, Gin Tonic...' : 'Es. Keller, Trappista, Session IPA, Faxe...'}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              {stappaCategory === 'vino_drink' ? (
                /* GRIGLIA 4 CASELLE ILLUSTRATE PER VINO & DRINK */
                <div className="bg-slate-900 border border-rose-500/30 rounded-2xl p-3.5 space-y-2.5 shadow-lg">
                  <div className="flex items-center justify-between">
                    <label className="block text-[10px] font-black uppercase text-rose-300">
                      Scegli Calice o Cocktail (Vale anche per il Capitano 👑)
                    </label>
                    <span className="text-[9px] font-bold text-slate-400">4 Scelte Rapide</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    {[
                      {
                        id: 'vino_rosso',
                        name: 'Vino Rosso',
                        sub: 'Calice rosso fermo / corposo',
                        pts: '+5 pt',
                        activeBorder: 'bg-rose-950/60 border-rose-400 text-white shadow-lg shadow-rose-500/15',
                        ptsColor: 'text-rose-300',
                        svg: (
                          <svg viewBox="0 0 48 48" className="w-12 h-12 mx-auto drop-shadow">
                            <path d="M22.5 29 V41 M16 42 H32" stroke="#e2e8f0" strokeWidth="2" strokeLinecap="round" />
                            <path d="M13 15 C12.5 24, 17 29, 24 29 C31 29, 35.5 24, 35 15 Z" fill="#9f1239" />
                            <ellipse cx="24" cy="15" rx="11" ry="2.2" fill="#be123c" />
                            <path d="M14 9 C12 22, 16.5 29, 24 29 C31.5 29, 36 22, 34 9 Z" stroke="#f1f5f9" strokeWidth="1.7" fill="none" strokeLinejoin="round" />
                            <path d="M16.5 13 C16 20, 18.5 25, 21.5 26.5" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" fill="none" opacity="0.65" />
                          </svg>
                        )
                      },
                      {
                        id: 'vino_bianco',
                        name: 'Vino Bianco',
                        sub: 'Calice bianco fresco / bollicine',
                        pts: '+5 pt',
                        activeBorder: 'bg-amber-950/50 border-yellow-300 text-white shadow-lg shadow-yellow-400/15',
                        ptsColor: 'text-yellow-300',
                        svg: (
                          <svg viewBox="0 0 48 48" className="w-12 h-12 mx-auto drop-shadow">
                            <path d="M24 29 V41 M17 42 H31" stroke="#e2e8f0" strokeWidth="2" strokeLinecap="round" />
                            <path d="M15.5 15.5 C15 23.5, 18.5 29, 24 29 C29.5 29, 33 23.5, 32.5 15.5 Z" fill="#fde047" fillOpacity="0.85" />
                            <ellipse cx="24" cy="15.5" rx="8.5" ry="1.8" fill="#fef08a" />
                            <circle cx="22" cy="24" r="0.9" fill="#ffffff" />
                            <circle cx="25.5" cy="21" r="1" fill="#ffffff" />
                            <circle cx="23.5" cy="18" r="0.8" fill="#ffffff" />
                            <path d="M16.5 8.5 C14.5 21, 18 29, 24 29 C30 29, 33.5 21, 31.5 8.5 Z" stroke="#f1f5f9" strokeWidth="1.7" fill="none" strokeLinejoin="round" />
                            <path d="M18 12.5 C17.5 19, 19.5 24, 22 26" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" fill="none" opacity="0.75" />
                          </svg>
                        )
                      },
                      {
                        id: 'drink_leggero',
                        name: 'Drink Leggero',
                        sub: 'Spritz, Gin Tonic, Aperitivo...',
                        pts: '+5 pt',
                        activeBorder: 'bg-orange-950/60 border-orange-400 text-white shadow-lg shadow-orange-500/15',
                        ptsColor: 'text-orange-300',
                        svg: (
                          <svg viewBox="0 0 48 48" className="w-12 h-12 mx-auto drop-shadow">
                            {/* Cannuccia */}
                            <path d="M27 28 L33 6 L37 6" stroke="#38bdf8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
                            {/* Fetta d'arancia */}
                            <circle cx="15" cy="11" r="5" fill="#f97316" stroke="#fde047" strokeWidth="1.4" />
                            {/* Stelo e Calice Spritz */}
                            <path d="M24 30 V41 M17 42 H31" stroke="#e2e8f0" strokeWidth="2" strokeLinecap="round" />
                            <path d="M13.5 14 C13.5 24, 17.5 30, 24 30 C30.5 30, 34.5 24, 34.5 14 Z" fill="#fb923c" />
                            {/* Cubetti di ghiaccio */}
                            <rect x="18" y="16" width="5" height="5" rx="1" fill="#ffffff" fillOpacity="0.65" transform="rotate(-10 20 18)" />
                            <rect x="24.5" y="18" width="5" height="5" rx="1" fill="#ffffff" fillOpacity="0.6" transform="rotate(12 27 20)" />
                            <path d="M13 10 C12.5 23, 17 30, 24 30 C31 30, 35.5 23, 35 10 Z" stroke="#f1f5f9" strokeWidth="1.7" fill="none" />
                          </svg>
                        )
                      },
                      {
                        id: 'drink_forte',
                        name: 'Drink Forte',
                        sub: 'Negroni, Long Island, Doppio...',
                        pts: '+7 pt',
                        activeBorder: 'bg-purple-950/60 border-amber-400 text-white shadow-lg shadow-amber-500/15',
                        ptsColor: 'text-amber-400',
                        svg: (
                          <svg viewBox="0 0 48 48" className="w-12 h-12 mx-auto drop-shadow">
                            {/* Base pesante in cristallo Old Fashioned */}
                            <rect x="11" y="37" width="26" height="4.5" rx="1.5" fill="#cbd5e1" fillOpacity="0.75" />
                            {/* Liquido ambrato-rubino intenso */}
                            <rect x="11" y="19" width="26" height="18.5" rx="1" fill="#b91c1c" />
                            {/* Maxi Cubo di Ghiaccio + Scorza d'arancia */}
                            <rect x="16" y="17" width="11" height="11" rx="2" fill="#e0f2fe" fillOpacity="0.7" stroke="#ffffff" strokeWidth="1" transform="rotate(-8 21 22)" />
                            <path d="M27 14 C31 12, 34 16, 30 21" stroke="#facc15" strokeWidth="2.5" strokeLinecap="round" fill="none" />
                            {/* Bicchiere Tumbler basso */}
                            <rect x="11" y="13" width="26" height="28.5" rx="2" stroke="#f1f5f9" strokeWidth="1.8" fill="none" />
                            <line x1="14" y1="16" x2="14" y2="35" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" opacity="0.65" />
                          </svg>
                        )
                      }
                    ].map(wd => {
                      const isSel = wineDrinkId === wd.id;
                      return (
                        <button
                          type="button"
                          key={wd.id}
                          onClick={() => setWineDrinkId(wd.id)}
                          className={`p-3 rounded-2xl border-2 text-center transition active:scale-95 flex flex-col items-center justify-between gap-1 ${
                            isSel ? wd.activeBorder : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                          }`}
                        >
                          {wd.svg}
                          <span className="text-xs font-black text-white block mt-1">{wd.name}</span>
                          <span className="text-[9px] text-slate-400 leading-tight block">{wd.sub}</span>
                          <span className={`text-xs font-black mt-0.5 px-2.5 py-0.5 rounded-full bg-slate-950/90 border border-white/10 ${wd.ptsColor}`}>
                            {wd.pts}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <>
                  {/* 1. Formato (4 Opzioni: 33cl, 50cl, 66cl, 1L) */}
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 space-y-2">
                    <label className="block text-[10px] font-bold uppercase text-slate-400">1. Formato</label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {[
                        { id: 'piccola33', name: 'Piccola 33cl', sub: '0,33 L', pts: '+3 pt' },
                        { id: 'spina50', name: 'Media 50cl', sub: '0,50 L', pts: '+5 pt' },
                        { id: 'boccione66', name: 'Boccione 66cl', sub: '0,66 L', pts: '+6.5 pt' },
                        { id: 'litro', name: 'Boccale 1 Litro', sub: '1,00 L', pts: '+10 pt' }
                      ].map(f => (
                        <button
                          type="button"
                          key={f.id}
                          onClick={() => setFormat(f.id)}
                          className={`p-2.5 rounded-xl border text-center transition ${format === f.id ? 'bg-amber-500/20 border-amber-400 text-white' : 'bg-slate-950 border-slate-800 text-slate-400'}`}
                        >
                          <span className="text-xs font-bold block">{f.name}</span>
                          <span className="text-[9px] text-slate-400 block">{f.sub}</span>
                          <span className="text-[10px] text-amber-400 font-black">{f.pts}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 2. Grado Alcolico (Strada A: x1.0 / x1.2 / x1.4) */}
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 space-y-2">
                    <label className="block text-[10px] font-bold uppercase text-slate-400">2. Grado Alcolico</label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[
                        { id: 'leggera', name: 'Leggera', sub: 'fino a 5,6°', mult: 'x1.0' },
                        { id: 'media', name: 'Media', sub: '5,6° - 7,5°', mult: 'x1.2' },
                        { id: 'forte', name: 'Forte', sub: 'oltre 7,5°', mult: 'x1.4' }
                      ].map(a => (
                        <button
                          type="button"
                          key={a.id}
                          onClick={() => setAbvTier(a.id)}
                          className={`p-2 rounded-xl border text-center transition ${abvTier === a.id ? 'bg-amber-500/20 border-amber-400 text-white' : 'bg-slate-950 border-slate-800 text-slate-400'}`}
                        >
                          <span className="text-xs font-bold block">{a.name}</span>
                          <span className="text-[9px] text-slate-400 block">{a.sub}</span>
                          <span className="text-[10px] text-amber-400 font-black">{a.mult}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 3. Qualità della Birra */}
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 space-y-2">
                    <label className="block text-[10px] font-bold uppercase text-slate-400">3. Qualità della Birra</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {[
                        { id: 'industriale', name: 'Industriale', sub: 'Commerciale standard', bonus: '+0 pt' },
                        { id: 'artigianale', name: 'Artigianale', sub: 'Bottiglia / Lattina craft', bonus: '+2 pt' },
                        { id: 'spina', name: 'Alla spina', sub: 'Spillata al pub', bonus: '+3 pt' },
                        { id: 'rumeno', name: 'Passaporto Rumeno', sub: 'Ceres, Tennent\'s, Faxe...', bonus: '-5 pt • 🥫 24h' }
                      ].map(q => (
                        <button
                          type="button"
                          key={q.id}
                          onClick={() => setQualityTier(q.id)}
                          className={`p-2.5 rounded-xl border text-center transition ${
                            qualityTier === q.id 
                              ? (q.id === 'rumeno' ? 'bg-red-500/20 border-red-500 text-white shadow-md shadow-red-500/10' : 'bg-amber-500/20 border-amber-400 text-white') 
                              : 'bg-slate-950 border-slate-800 text-slate-400'
                          }`}
                        >
                          <span className="text-xs font-bold block">{q.name}</span>
                          <span className="text-[9px] text-slate-400 block">{q.sub}</span>
                          <span className={`text-[10px] font-black ${q.id === 'rumeno' ? 'text-red-400' : 'text-amber-400'}`}>
                            {q.bonus}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 4. Tipologia / Stile della Birra */}
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 space-y-2">
                    <label className="block text-[10px] font-bold uppercase text-slate-400">4. Tipologia della Birra</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {[
                        { id: 'classica', name: 'Lager / Pils / Weiss', sub: 'Chiara o non filtrata classica', bonus: '+0 pt' },
                        { id: 'session', name: 'Session IPA / APA / Rossa', sub: 'Luppolata leggera o Ambrata', bonus: '+1 pt' },
                        { id: 'ipa', name: 'IPA / Double IPA / Stout', sub: 'Luppolo deciso o Scura', bonus: '+1.5 pt' },
                        { id: 'trappista', name: 'Trappista / Tripel / Quadrupel', sub: 'Speciale d\'Abbazia', bonus: '+2 pt' }
                      ].map(t => (
                        <button
                          type="button"
                          key={t.id}
                          onClick={() => setBeerTypeTier(t.id)}
                          className={`p-2.5 rounded-xl border text-center transition ${
                            beerTypeTier === t.id
                              ? 'bg-amber-500/20 border-amber-400 text-white'
                              : 'bg-slate-950 border-slate-800 text-slate-400'
                          }`}
                        >
                          <span className="text-xs font-bold block">{t.name}</span>
                          <span className="text-[9px] text-slate-400 block">{t.sub}</span>
                          <span className="text-[10px] text-amber-400 font-black">{t.bonus}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {/* BONUS 1: Sempre Noi */}
              <div 
                onClick={() => setBonusSempreNoi(!bonusSempreNoi)}
                className={`p-3.5 rounded-2xl border flex items-center justify-between cursor-pointer transition ${
                  bonusSempreNoi ? 'bg-emerald-950/60 border-emerald-400 text-white' : 'bg-slate-900 border-slate-800 text-slate-400'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Users className={`w-5 h-5 ${bonusSempreNoi ? 'text-emerald-400' : 'text-slate-500'}`} />
                  <div>
                    <span className="text-xs font-bold block">Bonus "Sempre noi"</span>
                    <span className="text-[10px] text-slate-400">Bevuta in compagnia con almeno altri 2 membri della lega</span>
                  </div>
                </div>
                <span className="text-sm font-black text-emerald-400">x1,3</span>
              </div> 

           {/* BONUS 2: Goccia d'Oro */}
              <div 
                onClick={() => {
                  if (!gocciaStatus.isOpen) {
                    showToast(
                      gocciaStatus.isTooEarly
                        ? '⏰ Troppo presto! Il Trofeo Goccia d\'Oro apre alle 07:00 del mattino.'
                        : '❌ Sei arrivato tardi! Il Trofeo Goccia d\'Oro è valido solo dalle 07:00 alle 12:30.',
                      'danger'
                    );
                    return;
                  }
                  setBonusGocciaDOro(!bonusGocciaDOro);
                }}
                className={`relative overflow-hidden p-3.5 rounded-2xl border flex items-center justify-between transition ${
                  !gocciaStatus.isOpen
                    ? 'bg-slate-950/90 border-red-500/40 text-slate-500 cursor-not-allowed opacity-85'
                    : bonusGocciaDOro
                    ? 'bg-amber-950/60 border-amber-400 text-white cursor-pointer'
                    : 'bg-slate-900 border-slate-800 text-slate-400 cursor-pointer'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div className="relative flex items-center justify-center w-7 h-7">
                    <Sun className={`w-5 h-5 ${gocciaStatus.isOpen && bonusGocciaDOro ? 'text-amber-400' : 'text-slate-600'}`} />
                    {!gocciaStatus.isOpen && (
                      <XCircle className="w-7 h-7 text-red-500 absolute inset-0 stroke-[2.5] drop-shadow" />
                    )}
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className={`text-xs font-bold ${!gocciaStatus.isOpen ? 'line-through text-slate-500' : ''}`}>
                        Trofeo "Goccia d'Oro"
                      </span>
                      {!gocciaStatus.isOpen && (
                        <span className="text-[9px] font-black uppercase bg-red-500/20 text-red-400 border border-red-500/40 px-1.5 py-0.2 rounded">
                          {gocciaStatus.isTooEarly ? 'Apre alle 07:00' : 'Arrivato Tardi!'}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-slate-400 block">
                      {gocciaStatus.isOpen
                        ? 'Fascia attiva (07:00 - 12:30): prima birra del mattino!'
                        : 'Fascia oraria 07:00 - 12:30 chiusa'}
                    </span>
                  </div>
                </div>
                <span className={`text-sm font-black ${!gocciaStatus.isOpen ? 'text-red-500 line-through' : 'text-amber-400'}`}>
                  +3 pt
                </span>
              </div>

              {/* BONUS 3: Terreno Scivoloso (Meteo Pioggia Roma • Attivazione Manuale) */}
              <div
                onClick={() => {
                  if (!rainStatus.isOpen) {
                    showToast(
                      '☀️ Campo asciutto a Roma! Il Bonus "Terreno Scivoloso" si sblocca solo quando piove in città.',
                      'warning'
                    );
                    return;
                  }
                  const nextVal = !bonusPioggia;
                  setBonusPioggia(nextVal);
                  if (nextVal) {
                    showToast(
                      '🌧️ Bonus "Terreno Scivoloso" (+2 pt) attivato! Attenzione: valido solo se piove nel tuo quartiere e sei fuori casa (VAR attivo)!',
                      'success'
                    );
                  }
                }}
                className={`relative overflow-hidden p-3.5 rounded-2xl border flex items-center justify-between transition ${
                  !rainStatus.isOpen
                    ? 'bg-slate-950/90 border-slate-800 text-slate-500 cursor-not-allowed opacity-85'
                    : bonusPioggia
                    ? 'bg-sky-950/70 border-sky-400 text-white cursor-pointer shadow-lg shadow-sky-500/15'
                    : 'bg-slate-900 border-sky-500/40 text-slate-300 cursor-pointer hover:border-sky-400'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div className="relative flex items-center justify-center w-7 h-7 text-lg">
                    <span className={!rainStatus.isOpen ? 'opacity-35 grayscale' : ''}>🌧️</span>
                    {!rainStatus.isOpen && (
                      <XCircle className="w-7 h-7 text-red-500 absolute inset-0 stroke-[2.5] drop-shadow" />
                    )}
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`text-xs font-bold ${!rainStatus.isOpen ? 'line-through text-slate-500' : 'text-white'}`}>
                        Bonus "Terreno Scivoloso"
                      </span>
                      <span className={`text-[9px] font-black uppercase px-1.5 py-0.2 rounded border ${
                        !rainStatus.isOpen
                          ? 'bg-slate-900 text-slate-400 border-slate-700'
                          : bonusPioggia
                          ? 'bg-sky-400 text-slate-950 border-sky-300'
                          : 'bg-sky-500/20 text-sky-300 border-sky-400/40'
                      }`}>
                        {!rainStatus.isOpen ? '☀️ Roma Asciutta' : bonusPioggia ? '🌧️ Attivo' : '🌧️ Tocca se piove qui'}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-400 block">
                      {rainStatus.desc}
                    </span>
                  </div>
                </div>
                <span className={`text-sm font-black shrink-0 ${!rainStatus.isOpen ? 'text-slate-600 line-through' : 'text-sky-400'}`}>
                  +2 pt
                </span>
              </div>   

      {/* TAG AMICI COMPATTO A SCOMPARSA (STESSA BIRRA PER TUTTI I TAGGATI) */}
              {(() => {
                const otherMembers = (activeLeague?.members || []).filter(m => m.id !== currentUser.id);
                if (otherMembers.length === 0) return null;
                const validTaggedIds = taggedMemberIds.filter(id => otherMembers.some(m => m.id === id));

                return (
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden transition">
                    <button
                      type="button"
                      onClick={() => setShowTagSelector(!showTagSelector)}
                      className="w-full p-3.5 flex items-center justify-between text-left hover:bg-slate-800/60 transition"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-lg shrink-0">🍻</span>
                        <div className="min-w-0">
                          <span className="text-xs font-bold text-white block">
                            Tagga chi prende la stessa birra
                          </span>
                          <span className="text-[10px] text-slate-400 block truncate">
                            {validTaggedIds.length === 0
                              ? 'Siete insieme? Basta 1 sola foto per accreditare i punti a tutti!'
                              : `In foto con te: ${otherMembers.filter(m => validTaggedIds.includes(m.id)).map(m => m.name).join(', ')}`}
                          </span>
                        </div>
                      </div>
                      <span className={`px-2.5 py-1 rounded-xl text-[10px] font-black uppercase shrink-0 border ${
                        validTaggedIds.length > 0
                          ? 'bg-amber-400 text-slate-950 border-amber-300 shadow'
                          : 'bg-slate-950 text-amber-300 border-amber-500/40'
                      }`}>
                        {validTaggedIds.length > 0 ? `+${validTaggedIds.length} Taggati` : 'Tagga +'}
                      </span>
                    </button>

                    {showTagSelector && (
                      <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-800 bg-slate-950/70 space-y-2">
                        <div className="flex flex-wrap gap-1.5">
                          {otherMembers.map(friend => {
                            const isSelected = validTaggedIds.includes(friend.id);
                            return (
                              <button
                                key={friend.id}
                                type="button"
                                onClick={() => handleToggleTagMember(friend.id)}
                                className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 border transition active:scale-95 ${
                                  isSelected
                                    ? 'bg-amber-400 text-slate-950 border-white shadow-md'
                                    : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-amber-400/50'
                                }`}
                              >
                                <span>{isSelected ? '✅' : '🍺'}</span>
                                <span>{friend.name}</span>
                                {friend.captainActive && <span title="Capitano Attivo">👑</span>}
                              </button>
                            );
                          })}
                        </div>
                        <p className="text-[10px] text-slate-400 leading-snug">
                          📸 <strong>Regola VAR:</strong> nella foto devono vedersi i bicchieri (o le facce) di tutti i taggati. Chi è taggato non potrà votare in Sala VAR e in caso di bocciatura il malus colpirà tutti!
                        </p>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Fotocamera Istantanea Ingrandita HD con Selfie + Flash */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-bold uppercase text-amber-400 flex items-center gap-1">
                    <Camera className="w-3.5 h-3.5" /> Fotocamera Live HD (Posteriore & Selfie)
                  </label>
                  <span className="text-[9px] text-emerald-400 uppercase font-black">Full HD 1080p</span>
                </div>

                {isCameraOpen ? (
                  <div className="space-y-2.5">
                    <div className="relative h-80 w-full rounded-2xl overflow-hidden bg-black border-2 border-amber-400 shadow-xl">
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        className={`w-full h-full object-cover ${cameraFacing === 'user' ? 'scale-x-[-1]' : ''}`}
                      />
                      <div className="pointer-events-none absolute inset-3 border border-amber-400/35 rounded-xl" />

                      {/* Luce Flash Schermo per Selfie e scatti al buio */}
                      {screenFlashActive && (
                        <div className="pointer-events-none absolute inset-0 bg-white z-30 animate-pulse" />
                      )}

                      {/* Barra Controlli Superiore sul Mirino: Flash ON/OFF + Gira Fotocamera (Selfie) */}
                      <div className="absolute top-3 left-3 right-3 flex items-center justify-between z-20">
                        <button
                          type="button"
                          onClick={handleToggleFlash}
                          className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase flex items-center gap-1.5 border shadow-lg backdrop-blur-md transition ${
                            flashEnabled
                              ? 'bg-amber-400 text-slate-950 border-white shadow-amber-400/40'
                              : 'bg-slate-950/85 text-slate-200 border-slate-700 hover:border-amber-400'
                          }`}
                        >
                          <Sun className="w-3.5 h-3.5" />
                          <span>{flashEnabled ? '⚡ Flash ON' : '⚡ Flash OFF'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleFlipCamera}
                          className="px-3 py-1.5 rounded-xl bg-slate-950/85 hover:bg-slate-900 text-amber-300 border border-amber-400/50 text-[10px] font-black uppercase flex items-center gap-1.5 shadow-lg backdrop-blur-md active:scale-95 transition"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>{cameraFacing === 'user' ? '🤳 Selfie' : '📷 Gira Selfie'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" onClick={stopCameraStream} className="py-3 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold">
                        Annulla
                      </button>
                      <button type="button" onClick={captureInstantPhoto} className="py-3 rounded-xl bg-amber-500 text-slate-950 text-xs font-black uppercase flex items-center justify-center gap-1.5 shadow-lg">
                        <Camera className="w-4 h-4" /> Scatta Ora!
                      </button>
                    </div>
                  </div>
                ) : capturedPhoto ? (
                  <div className="relative h-80 w-full rounded-2xl overflow-hidden border-2 border-emerald-500/60 bg-slate-950 shadow-xl">
                    <img src={capturedPhoto} alt="Scatto Live" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => startCamera()}
                      className="absolute bottom-3 right-3 bg-slate-950/90 text-amber-300 px-3.5 py-2 rounded-xl text-xs font-black border border-amber-400/50 flex items-center gap-1.5 shadow-lg"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Riscatta Foto
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => startCamera()}
                    className="w-full py-8 rounded-xl border-2 border-dashed border-amber-500/40 hover:border-amber-400 bg-slate-950/70 flex flex-col items-center justify-center gap-2 transition"
                  >
                    <Camera className="w-8 h-8 text-amber-400" />
                    <span className="text-xs font-black text-white uppercase">Apri Fotocamera e Scatta Istantanea</span>
                    <span className="text-[10px] text-slate-400">Scatto diretto richiesto dalla Sala VAR</span>
                  </button>
                )}

                <input
                  ref={fallbackCameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleFallbackCameraCapture}
                  className="hidden"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg"
              >
                🍻 Invia in Sala VAR ({calculatedDrink.total >= 0 ? `+${calculatedDrink.total}` : calculatedDrink.total} PT a testa)
              </button>
            </form>
          )}

          {/* TAB 3: SALA VAR */}
          {activeTab === 'var' && (
            <div className="space-y-4">
              <div className="bg-gradient-to-r from-red-950/70 to-slate-900 border border-red-500/40 rounded-2xl p-3.5 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase text-red-400 flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4" /> Sala VAR Centrale
                  </span>
                  <span className="text-[9px] font-mono uppercase bg-red-500/20 text-red-300 px-2 py-0.5 rounded-full font-bold">
                    {(activeLeague.feed || []).length} Foto in revisione
                  </span>
                </div>
                <p className="text-[11px] text-slate-300">
                  Con <strong>2 Conferme</strong> la birra è validata per tutti i partecipanti. Con <strong>2 Segnalazioni VAR</strong> il malus colpisce tutto il gruppo taggato!
                </p>
              </div>

              {(activeLeague.feed || []).length === 0 ? (
                <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-8 text-center space-y-2">
                  <CheckCircle2 className="w-10 h-10 text-emerald-400/70 mx-auto" />
                  <h3 className="text-xs font-black uppercase text-white">Nessuna foto in attesa di revisione</h3>
                  <p className="text-[11px] text-slate-400">
                    Tutte le bevute sono state giudicate (2/2) e rimosse dalla Sala VAR!
                  </p>
                </div>
              ) : (
                <div className="space-y-3.5">
                  {(activeLeague.feed || []).map(item => {
                    const isMyBeer = item.playerId === currentUser.id;
                    const isInGroup = isUserInBeerGroup(item, currentUser.id);
                    const participants = (item.participants && item.participants.length > 0)
                      ? item.participants
                      : [{ id: item.playerId, name: item.playerName }];
                    const taggedNames = participants.slice(1).map(p => p.name);
                    const approvalsList = item.approvals || [];
                    const varVotesList = item.varVotes || [];
                    const hasApproved = approvalsList.includes(currentUser.id);
                    const hasVotedVar = varVotesList.some(v => v.voterId === currentUser.id);

                    return (
                      <div key={item.id} className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-lg">
                        <div className="p-3 flex items-center justify-between gap-2 border-b border-slate-800/80">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {(() => {
                              const varMember = (activeLeague.members || []).find(
                                m => m.id === item.playerId || m.name?.toLowerCase() === item.playerName?.toLowerCase()
                              );
                              return (
                                <BeerGlassAvatar
                                  type={varMember?.glassType || item.glassType}
                                  size="sm"
                                  crushed={Boolean(item.isRumeno || isCrushedCanActive(varMember))}
                                  streakLevel={getMemberStreakLevel(varMember, clockTick)}
                                />
                              );
                            })()}
                            <div className="min-w-0">
                              <span className="text-xs font-black text-white block truncate">
                                {item.playerName}
                                {taggedNames.length > 0 && (
                                  <span className="text-amber-300"> + {taggedNames.join(', ')}</span>
                                )}
                              </span>
                              <span className="text-[10px] text-slate-400 block truncate">
                                {item.timestamp} • {item.location}
                              </span>
                            </div>
                          </div>
                          <span className={`text-xs font-black px-2.5 py-1 rounded-lg border shrink-0 ${
                            item.isCaptainBeer
                              ? 'bg-purple-500/20 text-purple-300 border-purple-400/40'
                              : 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                          }`}>
                            {item.isCaptainBeer ? `👑 CAP (${item.captainSlot}/4): ` : 'A testa: '}
                            {item.points >= 0 ? `+${item.points}` : item.points} pt
                          </span>
                        </div>

                        <div className={`relative w-full bg-slate-950 overflow-hidden select-none transition-all ${
                          varVotesList.length > 0 ? 'h-80 border-y-2 border-red-500' : 'h-80'
                        }`}>
                          {(() => {
                            const varPhotoSrc = item.photoUrl || varPhotosMap[item.id];
                            return varPhotoSrc ? (
                              <img src={varPhotoSrc} alt={item.beerName} className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-500">
                                <RefreshCw className="w-6 h-6 text-amber-400 animate-spin" />
                                <span className="text-[10px] font-bold uppercase">Caricamento foto VAR...</span>
                              </div>
                            );
                          })()}

                          {/* GRAFICA TV SKY SPORT / DAZN PULITA (SOLO SE VIENE CHIAMATO IL VAR!) */}
                          {varVotesList.length > 0 && (
                            <>
                              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/90 via-transparent to-black/50" />
                              <div className="pointer-events-none absolute inset-2 border border-red-500/50 rounded-lg animate-pulse" />

                              <div className="absolute top-2.5 right-2.5 flex items-center rounded-lg overflow-hidden shadow-xl border border-red-400/60">
                                <div className="bg-red-600 px-2.5 py-1 flex items-center gap-1.5">
                                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                                  <span className="text-[9px] font-black uppercase tracking-wider text-white">
                                    🚨 VAR CHECK • IN REVISIONE
                                  </span>
                                </div>
                                <div className="bg-slate-950/95 backdrop-blur-md px-2 py-1 text-[9px] font-mono font-bold text-amber-300">
                                  {item.timestamp}
                                </div>
                              </div>

                              <div className="absolute bottom-2 left-2.5 right-2.5 bg-slate-950/90 backdrop-blur-md border-l-4 border-red-500 rounded-r-xl px-3 py-2 shadow-2xl text-left">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[9px] font-black uppercase tracking-wider text-red-400 truncate">
                                    🖥️ ON-FIELD REVIEW PER POSSIBILE:
                                  </span>
                                  <span className="text-[8px] font-mono uppercase bg-red-500/20 text-red-200 border border-red-500/40 px-1.5 py-0.5 rounded shrink-0">
                                    VOTO {varVotesList.length}/2
                                  </span>
                                </div>
                                <div className="text-[11px] font-black text-amber-300 leading-tight mt-0.5 truncate">
                                  {varVotesList[0].reasonLabel}
                                </div>
                              </div>
                            </>
                          )}
                        </div>

                        <div className="p-3.5 space-y-3">
                          <div className="flex items-center justify-between">
                            <div>
                              <h3 className="text-xs font-black text-white">{item.beerName}</h3>
                              <p className="text-[10px] text-slate-400">
                                {item.formatLabel} • {item.abvLabel} • {item.styleLabel}
                              </p>
                              {item.bonuses?.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {item.bonuses.map((b, i) => (
                                    <span key={i} className="text-[9px] font-bold bg-amber-500/20 text-amber-300 px-1.5 py-0.2 rounded">
                                      {b}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                            <div className="text-right shrink-0 space-y-0.5">
                              <span className="text-[10px] text-emerald-400 font-black block">
                                ✅ {approvalsList.length}/2 Conferme
                              </span>
                              <span className="text-[10px] text-red-400 font-black block">
                                🚨 {varVotesList.length}/2 VAR
                              </span>
                            </div>
                          </div>

                          {varVotesList.length === 1 && (
                            <div className="bg-amber-500/15 border border-amber-500/40 rounded-xl p-2.5 text-[11px] text-amber-200 flex items-center gap-2">
                              <Eye className="w-4 h-4 text-amber-400 shrink-0" />
                              <span>
                                <strong>1° Voto VAR ({varVotesList[0].voterName}):</strong> "{varVotesList[0].reasonLabel}". Con il 2° voto il malus colpisce tutti i partecipanti!
                              </span>
                            </div>
                          )}

                          {isGodMode && (
                            <div className="grid grid-cols-2 gap-2 p-2 rounded-xl bg-amber-500/10 border border-amber-400/50">
                              <button
                                type="button"
                                onClick={() => handleGodForceVar(item, 'approve')}
                                className="py-1.5 px-2 rounded-lg bg-emerald-500 text-slate-950 text-[10px] font-black uppercase"
                              >
                                ⚡ Approva Subito
                              </button>
                              <button
                                type="button"
                                onClick={() => handleGodForceVar(item, 'delete')}
                                className="py-1.5 px-2 rounded-lg bg-red-600 text-white text-[10px] font-black uppercase"
                              >
                                ⚡ Cancella Foto
                              </button>
                            </div>
                          )}

                          {isMyBeer ? (
                            <div className="space-y-2 pt-1">
                              <div className="py-2 px-3 rounded-xl bg-slate-950 border border-slate-800 text-slate-400 text-[11px] font-bold flex items-center justify-center gap-2 text-center">
                                <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                                <span>
                                  {participants.length > 1
                                    ? `Brindisi di gruppo (${participants.length}): in attesa di 2 amici esterni al tavolo`
                                    : 'Tua bevuta: in attesa del giudizio di 2 amici della lega'}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleDeleteOwnBeer(item)}
                                disabled={varVotesList.length > 0}
                                className={`w-full py-2 px-3 rounded-xl text-xs font-black uppercase flex items-center justify-center gap-1.5 border transition ${
                                  varVotesList.length > 0
                                    ? 'bg-slate-950 border-slate-800 text-slate-600 cursor-not-allowed'
                                    : 'bg-red-500/15 hover:bg-red-500/25 border-red-500/40 text-red-300'
                                }`}
                              >
                                <Trash2 className="w-4 h-4" />
                                {varVotesList.length > 0
                                  ? 'Bloccata (Sotto indagine VAR)'
                                  : 'Hai sbagliato? Ritira ed Elimina Foto'}
                              </button>
                            </div>
                          ) : isInGroup ? (
                            <div className="py-2.5 px-3 rounded-xl bg-amber-500/10 border border-amber-400/40 text-amber-200 text-[11px] font-bold flex items-center justify-center gap-2 text-center">
                              <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                              <span>🍻 Sei taggato in questo brindisi! In attesa del giudizio di 2 amici esterni.</span>
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => handleApproveBeer(item.id)}
                                disabled={hasApproved || hasVotedVar}
                                className={`py-2.5 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 border transition ${
                                  hasApproved
                                    ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300 opacity-75'
                                    : 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-300'
                                }`}
                              >
                                <Check className="w-4 h-4" />
                                {hasApproved ? `Confermata (${approvalsList.length}/2)` : `Conferma (${approvalsList.length}/2)`}
                              </button>

                              <button
                                type="button"
                                onClick={() => handleOpenVarModal(item)}
                                disabled={hasVotedVar || hasApproved}
                                className={`py-2.5 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 border transition ${
                                  hasVotedVar
                                    ? 'bg-red-950/60 border-red-500/40 text-red-300 opacity-75'
                                    : 'bg-red-500/20 hover:bg-red-500/30 border-red-500/50 text-red-300'
                                }`}
                              >
                                <ShieldAlert className="w-4 h-4" />
                                {hasVotedVar ? `VAR (${varVotesList.length}/2)` : `Chiama VAR (${varVotesList.length}/2)`}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: ALBO D'ORO */}
          {activeTab === 'albo' && (
            <div className="space-y-4">
              <div className="bg-gradient-to-r from-amber-500/20 via-slate-900 to-slate-950 border border-amber-500/40 rounded-2xl p-3.5 space-y-3 shadow-xl">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase text-amber-400 flex items-center gap-1.5">
                    <Award className="w-4 h-4"/> Albo d'Oro Ufficiale
                  </span>
                  <span className="text-[9px] font-mono uppercase bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded-full font-bold">
                    {alboViewMode === 'globale' ? '🌍 Storico Totale' : '⚽ Trofei del Mese'}
                  </span>
                </div>

                {/* Selettore Globale vs Classifica Mensile */}
                <div className="grid grid-cols-2 gap-1.5 bg-slate-950 p-1.5 rounded-xl border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setAlboViewMode('globale')}
                    className={`py-2 rounded-lg text-[10px] font-black uppercase transition ${
                      alboViewMode === 'globale'
                        ? 'bg-amber-400 text-slate-950 shadow'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    🌍 Classifica Globale
                  </button>
                  <button
                    type="button"
                    onClick={() => setAlboViewMode('mensile')}
                    className={`py-2 rounded-lg text-[10px] font-black uppercase transition ${
                      alboViewMode === 'mensile'
                        ? 'bg-amber-400 text-slate-950 shadow'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    ⚽ Classifica Mensile
                  </button>
                </div>

                {/* Selettore del Mese (visibile solo in Classifica Mensile) */}
                {alboViewMode === 'mensile' && (
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
                    <div className="flex gap-1.5 overflow-x-auto pb-1">
                      {availableAlboMonths.map(mObj => (
                        <button
                          key={mObj.key}
                          type="button"
                          onClick={() => setSelectedAlboMonth(mObj.key)}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-black capitalize shrink-0 border transition ${
                            selectedAlboMonth === mObj.key
                              ? 'bg-amber-500/25 border-amber-400 text-white'
                              : 'bg-slate-950 border-slate-800 text-slate-400'
                          }`}
                        >
                          {mObj.label}
                        </button>
                      ))}
                    </div>
                    <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded shrink-0 ${
                      selectedAlboMonth < currentMonthKey
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    }`}>
                      {selectedAlboMonth < currentMonthKey ? '🏆 Assegnato' : '⏳ In Corso'}
                    </span>
                  </div>
                )}
              </div>

       <div className="space-y-3">
                {alboRecords.map(rec => (
                  <div
                    key={rec.id}
                    className={`p-4 rounded-2xl border ${rec.accent} shadow-lg flex items-center justify-between gap-3`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <AlboDrawing type={rec.drawingType} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-black uppercase tracking-wider text-white">
                            {rec.title}
                          </span>
                          {alboViewMode === 'mensile' && (
                            <span className="text-[9px] font-black uppercase px-1.5 py-0.2 rounded bg-amber-400 text-slate-950">
                              {selectedAlboMonth < currentMonthKey ? '🏆 Coppa Vinta' : 'Leader Mese'}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400 block">
                          {rec.subtitle}
                        </span>
                        <div className="mt-2 flex items-center gap-2">
                          <BeerGlassAvatar
                            type={rec.member.glassType}
                            size="sm"
                            crushed={isCrushedCanActive(rec.member)}
                            streakLevel={getMemberStreakLevel(rec.member, clockTick)}
                            lastDrinkAtMs={rec.member.lastDrinkAtMs}
                            beers={rec.member.beers}
                          />
                          <div className="truncate">
                            <span className="text-sm font-black text-amber-300 block truncate">
                              {rec.member.name}
                            </span>
                            <span className="text-[10px] font-bold text-slate-200 bg-slate-950/80 border border-slate-700 px-2 py-0.5 rounded-lg inline-block mt-0.5">
                              {rec.statBadge}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

         {/* TAB 5: IL CHIOSCO DEI GADGET & SISAL */}
          {activeTab === 'chiosco' && (
            <Chiosco
              isGodMode={isGodMode}
              currentUser={currentUser}
              members={activeLeague?.members || []}
              sisalChallenges={activeLeague?.sisalChallenges || []}
              sisalWeeklyCount={getSisalWeeklyCount(myMemberProfile, currentWeekKey)}
              sisalMaxWeekly={SISAL_MAX_WEEKLY_CHALLENGES}
              onCreateSisalChallenge={handleCreateSisalChallenge}
              onSubmitSisalScore={handleSubmitSisalScore}
              onDeclineSisalChallenge={handleDeclineSisalChallenge}
              ownedItems={myMemberProfile?.ownedItems || []}
              onToggleOwnItem={handleToggleChioscoItem}
            />
          )}
       <GodPinModal
         isOpen={showGodPinModal}
         onClose={() => setShowGodPinModal(false)}
         onUnlock={() => {
           setIsGodMode(true);
           localStorage.setItem('sempre_noi_god_mode', 'true');
           setShowGodPinModal(false);
           showToast('⚡ GOD MODE ATTIVATA! Tocca il logo per nasconderla.', 'success');
         }}
       />
        </main>
{/* MODALE BOLLETTINO MEDICO PERSONALE / SCHEDA BEVITORE */}
        {inspectedMember && (
          <div
            onClick={() => setInspectedMemberId(null)}
            className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-slate-900 border-2 border-amber-400 rounded-3xl max-w-sm w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl"
            >
              {/* Intestazione Superiore con Tappi d'Oro in alto */}
              <div className="bg-slate-950 px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                <span className="text-[11px] font-black uppercase text-amber-400 flex items-center gap-1.5">
                  🏥 Bollettino Medico • Scheda Bevitore
                </span>
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1 bg-amber-500/20 border border-amber-400/50 px-2.5 py-0.5 rounded-full">
                    <span className="text-xs">🪙</span>
                    <span className="text-[11px] font-black text-amber-300">
                      {inspectedMember.goldCaps || 0} Tappi
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspectedMemberId(null)}
                    className="w-7 h-7 rounded-lg bg-slate-800 text-slate-300 hover:text-white text-xs font-black flex items-center justify-center"
                  >
                    ✕
                  </button>
                </div>
              </div>

              <div className="p-4 overflow-y-auto space-y-4">
                {/* Identità del Bevitore */}
                <div className="flex items-center justify-between bg-slate-950 border border-slate-800 rounded-2xl p-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <BeerGlassAvatar
                      type={inspectedMember.glassType}
                      size="lg"
                      crushed={isCrushedCanActive(inspectedMember)}
                      streakLevel={getMemberStreakLevel(inspectedMember, clockTick)}
                      lastDrinkAtMs={inspectedMember.lastDrinkAtMs}
                      beers={inspectedMember.beers}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3 className="text-base font-black text-white truncate">
                          {inspectedMember.name}
                        </h3>
                        {inspectedMember.id === currentUser.id && (
                          <button
                            type="button"
                            onClick={handleOpenEditName}
                            className="p-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-300 transition shrink-0"
                            title="Modifica il tuo nome"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <span className="text-[10px] font-bold text-amber-400 uppercase block mt-0.5">
                        Posizione #{sortedMembers.findIndex(m => m.id === inspectedMember.id) + 1} in Classifica
                      </span>
                      {isCrushedCanActive(inspectedMember) && (
                        <span className="text-[9px] font-black bg-red-500/20 text-red-300 border border-red-500/40 px-1.5 py-0.5 rounded inline-block mt-1">
                          🥫 Penitenza Passaporto Rumeno Attiva
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* I 4 BOX STATISTICHE (PUNTI, BIRRE, LITRI, CARTELLINI/SIMULAZIONI) */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="bg-slate-950 border border-amber-500/30 rounded-2xl p-3 text-center">
                    <span className="text-[9px] font-black uppercase text-slate-400 block">Punteggio F1</span>
                    <span className="text-xl font-black text-amber-400 mt-0.5 block">
                      {inspectedMember.points} pt
                    </span>
                  </div>

                  <div className="bg-slate-950 border border-sky-500/30 rounded-2xl p-3 text-center">
                    <span className="text-[9px] font-black uppercase text-slate-400 block">Birre Scolate</span>
                    <span className="text-xl font-black text-sky-400 mt-0.5 block">
                      🍺 {inspectedMember.beers || 0}
                    </span>
                  </div>

                  <div className="bg-slate-950 border border-emerald-500/30 rounded-2xl p-3 text-center">
                    <span className="text-[9px] font-black uppercase text-slate-400 block">Litri Totali</span>
                    <span className="text-xl font-black text-emerald-400 mt-0.5 block">
                      ⛽ {(inspectedMember.liters ?? ((inspectedMember.beers || 0) * 0.5)).toFixed(1)} L
                    </span>
                  </div>

                  <div className="bg-slate-950 border border-red-500/30 rounded-2xl p-3 text-center">
                    <span className="text-[9px] font-black uppercase text-slate-400 block">Fedina Sala VAR</span>
                    <div className="flex items-center justify-center gap-2 mt-1 text-xs font-black">
                      <span title="Cartellini Gialli" className="text-yellow-400">🟨 {inspectedMember.yellowCards || 0}</span>
                      <span title="Simulazioni" className="text-orange-400">🚨 {inspectedMember.simulations || 0}</span>
                      <span title="Cartellini Rossi" className="text-red-500">🟥 {inspectedMember.redCards || 0}</span>
                    </div>
                  </div>
                </div>

         {/* PULSANTE DORATO "ALBUM SEMPRE NOI" (LIBRO DEI RICORDI FOTOGRAFICO) */}
                {(() => {
                  const playerMemoriesCount = (activeLeague.history || []).filter(
                    h => (h.hasPhoto || h.photoUrl) && (h.playerId === inspectedMember.id || h.playerName?.toLowerCase() === inspectedMember.name?.toLowerCase())
                  ).length;
                  return (
                    <button
                      type="button"
                      onClick={() => handleOpenAlbum(inspectedMember)}
                      className="w-full p-3.5 rounded-2xl bg-gradient-to-r from-amber-500/20 via-amber-500/10 to-slate-950 hover:from-amber-500/30 border-2 border-amber-400/70 flex items-center justify-between transition shadow-lg group"
                    >
                      <div className="flex items-center gap-3 text-left">
                        <div className="w-10 h-10 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center text-lg shadow shrink-0 group-hover:scale-105 transition">
                          📸
                        </div>
                        <div>
                          <span className="text-xs font-black uppercase text-amber-300 block tracking-wide">
                            Album Sempre Noi
                          </span>
                          <span className="text-[10px] text-slate-300 font-semibold block">
                            Libro dei ricordi di {inspectedMember.name} ({playerMemoriesCount} foto confermate)
                          </span>
                        </div>
                      </div>
                      <ChevronRight className="w-5 h-5 text-amber-400 shrink-0" />
                    </button>
                  );
                })()}

                {/* SEZIONE LIBERA "I MIEI AVERI" + CONSOLE GOD MODE */}
                <OwnedItemsShowcase
                  ownedItems={inspectedMember.ownedItems || []}
                  isMe={inspectedMember.id === currentUser.id}
                  playerName={inspectedMember.name}
                  onGoToChiosco={() => {
                    setInspectedMemberId(null);
                    setActiveTab('chiosco');
                  }}
                />

                {isGodMode && (
                  <div className="space-y-2">
                    <GodBollettinoConsole
                      member={inspectedMember}
                      onGodEdit={handleGodEditMember}
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const isBenchNow = getMemberStreakLevel(inspectedMember, Date.now()) === 'bench';
                          const targetId = inspectedMember.id;
                        updateLeagueSafelyOnCloud(activeLeagueId, (freshLeague) => ({
                            ...freshLeague,
                            members: (freshLeague.members || []).map(m =>
                              m.id !== targetId ? m : {
                                ...m,
                                dailyCount: 0,
                                lastDrinkAtMs: isBenchNow
                                  ? Date.now()
                                  : Date.now() - (6 * 24 * 60 * 60 * 1000)
                              }
                            )
                          }));
                          showToast(
                            isBenchNow
                              ? `🍺 ${inspectedMember.name} è tornato titolare (bicchiere pieno)!`
                              : `🪑 ${inspectedMember.name} spedito in panchina (bicchiere vuoto e ragnatela)!`,
                            'success'
                          );
                        }}
                        className="py-2.5 px-2 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-[10px] font-black uppercase flex items-center justify-center gap-1 shadow transition active:scale-95"
                      >
                        {getMemberStreakLevel(inspectedMember, clockTick) === 'bench'
                          ? '🍺 Togli Panchina'
                          : '🪑 Manda in Panchina'}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (!window.confirm(`⚠️ Vuoi davvero espellere definitivamente "${inspectedMember.name}" dalla lega?`)) return;
                          const targetId = inspectedMember.id;
                          const targetName = inspectedMember.name;
                          updateLeagueSafelyOnCloud(activeLeagueId, (freshLeague) => {
                            (freshLeague.feed || []).forEach(f => {
                              if (f.playerId === targetId && f.inVarCloud) {
                                deleteVarBeerFromCloud(activeLeagueId, f.id);
                              }
                            });
                            return {
                              ...freshLeague,
                              members: (freshLeague.members || []).filter(m => m.id !== targetId),
                              feed: (freshLeague.feed || []).filter(f => f.playerId !== targetId)
                            };
                          });
                          setInspectedMemberId(null);
                          showToast(`🚫 ${targetName} è stato espulso dalla lega.`, 'warning');
                        }}
                        className="py-2.5 px-2 rounded-2xl bg-red-950/80 hover:bg-red-900 border border-red-500/60 text-red-200 text-[10px] font-black uppercase flex items-center justify-center gap-1 shadow transition active:scale-95"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-red-400 shrink-0" />
                        <span>Espelli</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="p-3 bg-slate-950 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setInspectedMemberId(null)}
                  className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black uppercase rounded-xl"
                >
                  Chiudi Bollettino Medico
                </button>
              </div>
            </div>
          </div>
        )}

        {/* =====================================================================
            📸 MODALE "ALBUM SEMPRE NOI" (CARICAMENTO ON-DEMAND DAL CLOUD /ALBUMS)
        ===================================================================== */}
        {albumMember && (
          <div
            onClick={() => setAlbumMember(null)}
            className="fixed inset-0 z-[70] bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-slate-900 border-2 border-amber-400 rounded-3xl max-w-md w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
            >
              {/* Header Album */}
              <div className="bg-slate-950 px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                <div>
                  <span className="text-xs font-black uppercase text-amber-400 flex items-center gap-1.5">
                    📸 Album Sempre Noi
                  </span>
                  <span className="text-[10px] text-slate-400 font-bold block">
                    Archivio Cloud illimitato delle bevute confermate
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setAlbumMember(null)}
                  className="w-8 h-8 rounded-xl bg-slate-800 text-slate-300 hover:text-white text-xs font-black flex items-center justify-center"
                >
                  ✕
                </button>
              </div>

              {/* Selettore: Solo di questo Giocatore vs Tutta la Lega */}
              <div className="grid grid-cols-2 gap-1.5 p-2 bg-slate-950/90 border-b border-slate-800">
                <button
                  type="button"
                 onClick={() => { setAlbumFilterMode('player'); setAlbumVisibleCount(10); }}
                  className={`py-2 rounded-xl text-[10px] font-black uppercase transition ${
                    albumFilterMode === 'player'
                      ? 'bg-amber-400 text-slate-950 shadow'
                      : 'bg-slate-900 text-slate-400 hover:text-white'
                  }`}
                >
                  🍺 Birre di {albumMember.name}
                </button>
                <button
                  type="button"
                  onClick={() => { setAlbumFilterMode('all'); setAlbumVisibleCount(10); }}
                  className={`py-2 rounded-xl text-[10px] font-black uppercase transition ${
                    albumFilterMode === 'all'
                      ? 'bg-amber-400 text-slate-950 shadow'
                      : 'bg-slate-900 text-slate-400 hover:text-white'
                  }`}
                >
                  🏆 Tutta la Lega
                </button>
              </div>

              {/* Griglia Polaroid dei Ricordi */}
              <div className="p-3.5 overflow-y-auto flex-1">
                {(() => {
                  const allWithPhotos = (activeLeague.history || []).filter(
                    h => h && (h.hasPhoto || h.photoUrl || albumPhotosMap[h.photoId || h.id])
                  );
                  const filteredMemories = albumFilterMode === 'player'
                    ? allWithPhotos.filter(h => h.playerId === albumMember.id || h.playerName?.toLowerCase() === albumMember.name?.toLowerCase())
                    : allWithPhotos.filter((h, idx, arr) => arr.findIndex(x => (x.photoId || x.id) === (h.photoId || h.id)) === idx);

                  

                  if (filteredMemories.length === 0) {
                    return (
                      <div className="py-12 px-4 text-center space-y-2.5">
                        <div className="text-4xl">📖</div>
                        <h4 className="text-xs font-black uppercase text-white">
                          Nessuna foto ancora in archivio!
                        </h4>
                        <p className="text-[11px] text-slate-400 leading-relaxed">
                          Appena una birra riceve le <strong>2 conferme in Sala VAR</strong>, la sua foto viene stampata automaticamente qui nell'<strong>Album Sempre Noi</strong> con data e orario!
                        </p>
                      </div>
                    );
                  }

                 const visibleMemories = filteredMemories.slice(0, albumVisibleCount);
                  const remainingCount = filteredMemories.length - visibleMemories.length;

                  return (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-2.5">
                        {visibleMemories.map(mem => {
                          const photoSrc = albumPhotosMap[mem.photoId || mem.id] || mem.photoUrl;
                          const fallbackDate = mem.timestampMs ? new Date(Number(mem.timestampMs)) : new Date();
                          const displayDate = mem.dateStr || fallbackDate.toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: 'numeric' });
                          const displayTime = mem.timeStr || fallbackDate.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });

                          return (
                            <div
                              key={mem.id}
                              onClick={() => photoSrc && setZoomedMemory({ ...mem, photoUrl: photoSrc, displayDate, displayTime })}
                              className="bg-slate-950 border border-slate-800 hover:border-amber-400/70 rounded-2xl overflow-hidden shadow-lg cursor-pointer transition active:scale-95 flex flex-col text-left group"
                            >
                              <div className="relative h-40 w-full bg-black overflow-hidden flex items-center justify-center">
                                {photoSrc ? (
                                  <img
                                    src={photoSrc}
                                    alt={mem.beerName || 'Birra'}
                                    loading="lazy"
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                  />
                                ) : (
                                  <span className="text-[10px] font-bold text-slate-500 animate-pulse">
                                    Caricamento foto...
                                  </span>
                                )}
                                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-black/40" />
                                <span className="absolute top-2 right-2 bg-amber-400 text-slate-950 text-[9px] font-black px-2 py-0.5 rounded-md shadow">
                                  {mem.points >= 0 ? `+${mem.points}` : mem.points} pt
                                </span>
                                <div className="absolute bottom-1.5 left-2 right-2">
                                  <span className="text-[9px] font-mono font-bold text-amber-300 bg-slate-950/85 px-1.5 py-0.5 rounded border border-amber-400/30 inline-block">
                                    📅 {displayDate} • {displayTime}
                                  </span>
                                </div>
                              </div>

                              <div className="p-2.5 space-y-0.5">
                                <span className="text-[11px] font-black text-white block truncate">
                                  {mem.beerName || 'Birra Confermata'}
                                </span>
                                <span className="text-[9px] font-bold text-slate-400 block truncate">
                                  🍺 {mem.playerName} • {String(mem.formatLabel || '').split(' (')[0] || `${mem.liters || 0.5}L`}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {remainingCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setAlbumVisibleCount(c => c + 10)}
                          disabled={isLoadingAlbum}
                          className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-amber-400/50 text-amber-300 text-xs font-black uppercase transition"
                        >
                          {isLoadingAlbum ? '⏳ Caricamento...' : `📸 Carica altre foto (${remainingCount} rimanenti)`}
                        </button>
                      )}
                    </div>
                  ); 
                })()}
              </div>

           <div className="p-3 bg-slate-950 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setAlbumMember(null)}
                  className="w-full py-2.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-black uppercase"
                >
                  Chiudi Album Sempre Noi
                </button>
              </div>
            </div>
          </div>
        )}

        {/* =====================================================================
            👻 PULSANTE FLOTTANTE + RADAR "SPIA TUTTE LE LEGHE" (SOLO GOD MODE)
        ===================================================================== */}
        {isGodMode && (
          <div className="fixed bottom-20 right-3 z-[85] flex flex-col items-end gap-1.5">
            {/* Avviso se ti trovi già dentro una lega altrui in modalità Fantasma */}
            {activeLeague && !(activeLeague.members || []).some(m => m.id === currentUser?.id) && (
              <span className="px-2.5 py-1 rounded-full bg-purple-950/95 border border-purple-400 text-purple-200 text-[9px] font-black uppercase shadow-lg">
                👻 Sei Invisibile in questa Lega
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowGhostLeaguesModal(true)}
              className="px-3.5 py-2 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 text-slate-950 font-black text-[10px] uppercase tracking-wider shadow-[0_0_20px_rgba(251,191,36,0.6)] border-2 border-white flex items-center gap-1.5 active:scale-95 transition"
            >
              <span>👻 Spia Leghe ({leagues.length})</span>
            </button>
          </div>
        )}

        {isGodMode && showGhostLeaguesModal && (
          <div
            onClick={() => setShowGhostLeaguesModal(false)}
            className="fixed inset-0 z-[260] bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-slate-900 border-2 border-amber-400 rounded-3xl max-w-md w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl"
            >
              {/* Header Radar Fantasma */}
              <div className="bg-slate-950 px-4 py-3.5 border-b border-slate-800 flex items-center justify-between">
                <div>
                  <span className="text-xs font-black uppercase text-amber-400 flex items-center gap-1.5">
                    👻 Radar Globale Leghe • Modalità Fantasma
                  </span>
                  <span className="text-[10px] text-slate-400 font-bold block">
                    {leagues.length} leghe totali presenti nel database (Tu sei 100% invisibile)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGhostLeaguesModal(false)}
                  className="w-8 h-8 rounded-xl bg-slate-800 text-slate-300 hover:text-white text-xs font-black flex items-center justify-center"
                >
                  ✕
                </button>
              </div>

              {/* Lista di tutte le leghe dell'app con classifica interna */}
              <div className="p-3.5 overflow-y-auto flex-1 space-y-3">
                {leagues.map((lg) => {
                  const isMyLeague = (lg.members || []).some(m => m.id === currentUser?.id);
                  const isCurrentlyViewing = activeLeagueId === lg.id;
                  const sortedMembers = [...(lg.members || [])].sort((a, b) => (b.points || 0) - (a.points || 0));
                  const totalBeers = sortedMembers.reduce((sum, m) => sum + (m.beers || 0), 0);
                  const pendingVar = (lg.feed || []).length;

                  return (
                    <div
                      key={lg.id}
                      className={`rounded-2xl p-3.5 border-2 space-y-2.5 ${
                        isCurrentlyViewing
                          ? 'bg-amber-500/10 border-amber-400'
                          : 'bg-slate-950 border-slate-800'
                      }`}
                    >
                      {/* Intestazione Lega */}
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h4 className="text-sm font-black text-white uppercase">
                              {lg.name}
                            </h4>
                            <span className={`text-[8px] font-black uppercase px-2 py-0.5 rounded-full ${
                              isMyLeague
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                                : 'bg-purple-500/20 text-purple-300 border border-purple-400/40'
                            }`}>
                              {isMyLeague ? '✅ Sei Membro' : '👻 Lega Esterna'}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono text-slate-400 block mt-0.5">
                            Codice: <strong className="text-amber-300">{lg.inviteCode || lg.id}</strong> • 👥 {sortedMembers.length} iscritti • 🍺 {totalBeers} birre • 🖥️ {pendingVar} al VAR
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveLeagueId(lg.id);
                              setActiveTab('classifica');
                              setShowGhostLeaguesModal(false);
                            }}
                            className="px-2.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-[9px] font-black uppercase shadow"
                          >
                            {isCurrentlyViewing ? '👁️ Già Dentro' : '👻 Entra Fantasma'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setLeagueToDelete(leagueToDelete?.id === lg.id ? null : lg)}
                            className="p-1.5 rounded-xl bg-red-500/20 hover:bg-red-500/35 border border-red-500/50 text-red-300 transition"
                            title="Elimina definitivamente questa lega"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Box di conferma eliminazione rapida dentro il Radar Fantasma */}
                      {leagueToDelete?.id === lg.id && (
                        <div className="bg-red-950/90 border border-red-400 rounded-xl p-2.5 space-y-2 text-center">
                          <p className="text-[10px] font-bold text-red-100">
                            ⚠️ Eliminare definitivamente la lega <strong className="text-white">"{lg.name}"</strong> e tutte le sue foto dal database?
                          </p>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => setLeagueToDelete(null)}
                              className="py-1.5 rounded-lg bg-slate-900 text-slate-300 text-[10px] font-bold"
                            >
                              Annulla
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (cleanDbUrl) {
                                  try {
                                    await fetch(`${cleanDbUrl}/albums/${lg.id}.json`, { method: 'DELETE' });
                                  } catch (e) {}
                                }
                                handleConfirmDeleteLeague();
                              }}
                              className="py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[10px] font-black uppercase shadow"
                            >
                              🗑️ Sì, Elimina Ora
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Mini-Classifica di chi c'è dentro e i loro punti */}
                      <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2 space-y-1">
                        {sortedMembers.length === 0 ? (
                          <span className="text-[10px] text-slate-500 italic block text-center py-1">
                            Nessun giocatore in questa lega
                          </span>
                        ) : (
                          sortedMembers.map((m, idx) => (
                            <div
                              key={m.id || idx}
                              className="flex items-center justify-between text-[10px] px-1.5 py-1 rounded-lg bg-slate-950/60"
                            >
                              <span className="font-bold text-white truncate">
                                {idx + 1}. {m.name} {m.role === 'Admin' || m.role === 'Fondatore' ? '👑' : ''}
                              </span>
                              <span className="font-mono font-black text-amber-400 shrink-0">
                                {m.points || 0} pt • {m.beers || 0}🍺 ({Number(m.liters ?? ((m.beers || 0) * 0.5)).toFixed(1)}L)
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="p-3 bg-slate-950 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowGhostLeaguesModal(false)}
                  className="w-full py-2.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-black uppercase"
                >
                  Chiudi Radar Fantasma
                </button>
              </div>
            </div>
          </div>
        )}  
        {/* =====================================================================
            🔍 ZOOM POLAROID A TUTTO SCHERMO DEL SINGOLO RICORDO
        ===================================================================== */}
        {zoomedMemory && (
          <div
            onClick={() => setZoomedMemory(null)}
            className="fixed inset-0 z-[80] bg-black/95 backdrop-blur-md flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-slate-900 border-2 border-amber-400 rounded-3xl max-w-sm w-full overflow-hidden shadow-2xl space-y-3 p-3.5 text-left"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BeerGlassAvatar type={zoomedMemory.glassType || 'weiss'} size="sm" />
                  <div>
                    <span className="text-xs font-black text-white block">{zoomedMemory.playerName}</span>
                    <span className="text-[10px] font-mono text-amber-300 font-bold">
                      📅 {zoomedMemory.displayDate} • 🕒 Ore {zoomedMemory.displayTime}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setZoomedMemory(null)}
                  className="w-8 h-8 rounded-full bg-slate-800 text-slate-300 hover:text-white text-xs font-black flex items-center justify-center"
                >
                  ✕
                </button>
              </div>

              <div className="relative h-96 w-full rounded-2xl overflow-hidden bg-black border border-slate-700">
                <img
                  src={zoomedMemory.photoUrl}
                  alt={zoomedMemory.beerName || 'Ricordo'}
                  className="w-full h-full object-cover"
                />
                <div className="absolute top-3 right-3 bg-amber-400 text-slate-950 px-3 py-1 rounded-xl text-xs font-black shadow-xl">
                  {zoomedMemory.points >= 0 ? `+${zoomedMemory.points}` : zoomedMemory.points} PT
                </div>
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3 space-y-1">
                <h3 className="text-sm font-black text-amber-400">{zoomedMemory.beerName || 'Birra Confermata'}</h3>
                <p className="text-[11px] text-slate-300 font-semibold">
                  {[zoomedMemory.formatLabel, zoomedMemory.abvLabel, zoomedMemory.styleLabel].filter(Boolean).join(' • ') || `Formato ${zoomedMemory.liters || 0.5}L`}
                </p>
              </div>

              <div className="flex gap-2">
                {isGodMode && (
                  <button
                    type="button"
                    onClick={() => handleDeleteAlbumMemory(zoomedMemory.id)}
                    className="py-2.5 px-3 rounded-xl bg-red-600/20 border border-red-500/50 text-red-300 text-xs font-black uppercase"
                  >
                    🗑️ Elimina
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setZoomedMemory(null)}
                  className="flex-1 py-2.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-black uppercase"
                >
                  Chiudi Foto
                </button>
              </div>
            </div>
          </div>
        )}    
        

        {/* MODALE CAMBIA SOPRANNOME (DENTRO LA LEGA) */}
        {showEditNameModal && (
          <div className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
            <form onSubmit={handleUpdateUsername} className="bg-slate-900 border-2 border-amber-400 rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl">
              <h3 className="text-sm font-black uppercase text-amber-400 flex items-center gap-1.5">
                <Pencil className="w-4 h-4" /> Cambia il tuo Soprannome
              </h3>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Nuovo Nome Bevitore</label>
                <input
                  type="text"
                  required
                  maxLength={22}
                  value={editNicknameValue}
                  onChange={(e) => setEditNicknameValue(e.target.value)}
                  placeholder="Es. Il Sindaco del 74"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
                />
                <span className="text-[10px] text-slate-400 block mt-1">
                  Il nuovo nome sarà subito visibile a tutti senza perdere punti!
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2">
                <button type="button" onClick={() => setShowEditNameModal(false)} className="py-2.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold">
                  Annulla
                </button>
                <button type="submit" className="py-2.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-black uppercase">
                  Salva Nome
                </button>
              </div>
            </form>
          </div>
        )}
       {/* MODALE REGOLE UFFICIALI (A 2 PAGINE: COME SI GIOCA + PUNTI E BONUS) */}
        {showRulesModal && (
          <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-slate-900 border-2 border-amber-400 rounded-2xl max-w-sm w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
              <div className="bg-slate-950 px-4 py-3 border-b border-slate-800 flex justify-between items-center">
                <span className="text-xs font-black uppercase text-amber-400 flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4" /> Regolamento Sempre Noi
                </span>
                <button
                  type="button"
                  onClick={() => setShowRulesModal(false)}
                  className="px-2 py-1 rounded-lg bg-slate-800 text-slate-300 text-xs font-bold"
                >
                  ✕
                </button>
              </div>

              {/* Selettore delle 2 Pagine */}
              <div className="grid grid-cols-2 gap-1.5 p-2 bg-slate-950/90 border-b border-slate-800">
                <button
                  type="button"
                  onClick={() => setRulesPage('intro')}
                  className={`py-2 rounded-xl text-[10px] font-black uppercase transition ${
                    rulesPage === 'intro'
                      ? 'bg-amber-400 text-slate-950 shadow'
                      : 'bg-slate-900 text-slate-400 hover:text-white'
                  }`}
                >
                  🍺 1. Come si Gioca
                </button>
                <button
                  type="button"
                  onClick={() => setRulesPage('punti')}
                  className={`py-2 rounded-xl text-[10px] font-black uppercase transition ${
                    rulesPage === 'punti'
                      ? 'bg-amber-400 text-slate-950 shadow'
                      : 'bg-slate-900 text-slate-400 hover:text-white'
                  }`}
                >
                  ⚡ 2. Punti & Bonus
                </button>
              </div>

{/* CONTENUTO PAGINA 1: INTRODUZIONE GENERALE */}
              {rulesPage === 'intro' ? (
                <div className="p-4 overflow-y-auto space-y-2.5 text-xs text-slate-300">
                  <div className="p-3 rounded-xl bg-gradient-to-r from-amber-500/15 to-slate-950 border border-amber-500/30 space-y-1">
                    <span className="text-[10px] font-black uppercase text-amber-400 block">
                      🍻⚽ Benvenuto nel Fantabirra Ufficiale
                    </span>
                    <p className="text-[11px] leading-relaxed text-slate-200">
                      Crea la lega con i tuoi compagni di bevute e scendi in campo al bancone! Qui ogni pinta vale punti pesanti: si gioca tutti contro tutti a colpi di luppolo, doppiette e chiamate al VAR per incoronare il vero <strong>Bomber</strong> della compagnia.
                    </p>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                    <span className="text-[10px] font-black uppercase text-sky-400 block">
                      1️⃣ Stappa, Slot Machine e Scatta Live
                    </span>
                    <p className="text-[11px] leading-snug">
                      Gira la <strong>Slot Machine</strong> settimanale per pescare il tuo imprevisto (se fallisci sono -2 pt!). Scegli formato, gradi e qualità su <strong>Stappa!</strong> e scatta la foto in diretta: niente foto galleria!
                    </p>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                    <span className="text-[10px] font-black uppercase text-emerald-400 block">
                      2️⃣ Il Giudizio della Sala VAR
                    </span>
                    <p className="text-[11px] leading-snug">
                      La tua foto finisce al vaglio della <strong>Sala VAR</strong>: servono <strong>2 conferme</strong> degli amici per convalidare la bevuta e sbloccare i punti missione. Attenzione alle simulazioni e ai cartellini!
                    </p>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                    <span className="text-[10px] font-black uppercase text-purple-400 block">
                      3️⃣ Panchina, Gazzetta e Chiosco
                    </span>
                    <p className="text-[11px] leading-snug">
                      Chi sta a secco per 5+ giorni finisce in <strong>Panchina</strong> con ragnatele e bicchiere vuoto! Ogni impresa finisce sulla <strong>Gazzetta</strong> e i Tappi d'Oro 🪙 sbloccano le carte del <strong>Chiosco</strong>.
                    </p>
                  </div>
                </div>
              ) : (
                /* CONTENUTO PAGINA 2: PUNTI, BONUS, CAPITANO, SLOT E PANCHINA AGGIORNATI */
                <div className="p-4 overflow-y-auto space-y-3 text-xs text-slate-300">
                  <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                    <span className="text-[10px] font-black uppercase text-amber-400">1. Formati, Gradi, Qualità e Stile</span>
                    <div className="flex justify-between"><span>33cl / 50cl / 66cl / 1 Litro</span><strong className="text-white">+3 / +5 / +6.5 / +10 pt</strong></div>
                    <div className="flex justify-between"><span>Leggera (≤5,6°) / Media / Forte (&gt;7,5°)</span><strong className="text-white">x1.0 / x1.2 / x1.4</strong></div>
                    <div className="flex justify-between"><span>Industriale / Artigianale / Alla spina</span><strong className="text-amber-400">+0 / +2 / +3 pt</strong></div>
                    <div className="flex justify-between"><span>Stile: Classica / Session / IPA-Stout / Abbazia</span><strong className="text-amber-300">+0 / +1 / +1.5 / +2 pt</strong></div>
                    <div className="flex justify-between"><span>Bonus "Sempre noi" (con +2 membri lega)</span><strong className="text-emerald-400">x1.3</strong></div>
                    <div className="flex justify-between"><span>Passaporto Rumeno (Ceres, Tennent's, Faxe...)</span><strong className="text-red-400">-5 pt + 🥫 24h</strong></div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-950 border border-amber-500/30 space-y-1">
                    <span className="text-[10px] font-black uppercase text-amber-300">2. Slot Machine Imprevisti</span>
                    <div className="flex justify-between"><span>Completamento sfida (Uno-Due, Super Peroni...)</span><strong className="text-amber-400">+2.0 a +3.5 pt</strong></div>
                    <div className="flex justify-between"><span>Missione scaduta / non completata</span><strong className="text-red-400">-2 pt di penalità</strong></div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-950 border border-purple-500/30 space-y-1">
                    <span className="text-[10px] font-black uppercase text-purple-400">3. Capitano 4 ore & Panchina</span>
                    <div className="flex justify-between"><span>4 Birre validate nelle 4h (Venerdì/Sabato)</span><strong className="text-purple-300">Punti Doppi (x2)</strong></div>
                    <div className="flex justify-between"><span>Meno di 4 birre a fine 4h</span><strong className="text-red-500">0 pt birre e Malus -20 pt</strong></div>
                    <div className="flex justify-between"><span>Panchinaro (Assente da 5+ giorni)</span><strong className="text-slate-400">Bicchiere vuoto + Ragnatela</strong></div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-950 border border-red-500/30 space-y-1">
                    <span className="text-[10px] font-black uppercase text-red-400">4. Sala VAR (2 Voti)</span>
                    <div className="flex justify-between"><span>2 Conferme dagli amici</span><strong className="text-emerald-400">+Punti Drink & Missioni</strong></div>
                    <div className="flex justify-between"><span>🟨 Giallo: foto a metà (non allo stappo)</span><strong className="text-yellow-400">Solo -2 pt</strong></div>
                    <div className="flex justify-between"><span>🚨 Simulazione: info/bonus falsi o foto vuota</span><strong className="text-red-400">Solo -5 pt</strong></div>
                    <div className="flex justify-between"><span>🟥 Rosso: birra analcolica / radler</span><strong className="text-red-500">Solo -10 pt</strong></div>
                  </div>
                </div>
              )}

              <div className="p-3 bg-slate-950 border-t border-slate-800 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRulesPage(rulesPage === 'intro' ? 'punti' : 'intro')}
                  className="py-2.5 bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-black uppercase rounded-xl"
                >
                  {rulesPage === 'intro' ? 'Vedi Punti ▸' : '◂ Come si Gioca'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowRulesModal(false)}
                  className="py-2.5 bg-amber-500 text-slate-950 text-xs font-black uppercase rounded-xl"
                >
                  Ho Capito
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODALE GAZZETTA */}
        {showGazzettaModal && (
          <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-slate-900 border-2 border-amber-400 rounded-2xl max-w-sm w-full max-h-[82vh] flex flex-col overflow-hidden shadow-2xl">
              <div className="bg-gradient-to-r from-red-600 via-amber-500 to-amber-400 px-4 py-3 flex items-center justify-between text-slate-950 font-black text-xs uppercase">
                <span>Gazzetta del Sempre Noi (24h)</span>
                <button
                  type="button"
                  onClick={() => setShowGazzettaModal(false)}
                  className="px-2 py-1 rounded-lg bg-slate-950/20 text-slate-950 text-xs font-black"
                >
                  ✕
                </button>
              </div>

              <div className="p-3.5 overflow-y-auto space-y-2.5 flex-1">
                {activeGazzettaList.length === 0 ? (
                  <div className="text-center py-8 space-y-2 text-slate-400">
                    <Newspaper className="w-8 h-8 mx-auto text-slate-600" />
                    <p className="text-xs font-bold">Nessuna notizia nelle ultime 24 ore!</p>
                  </div>
                ) : (
                  activeGazzettaList.map(news => (
                    <div
                      key={news.id}
                      className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-1.5 shadow"
                    >
                      <div className="flex items-center justify-between">
                        <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded ${news.badgeColor}`}>
                          {news.icon} {news.category}
                        </span>
                        <span className="text-[9px] text-slate-500 font-mono">
                          {news.dateLabel} • {news.timestamp}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-slate-100 leading-snug">
                        {news.text}
                      </p>
                    </div>
                  ))
                )}
              </div>

              <div className="p-3 border-t border-slate-800 bg-slate-950">
                <button
                  type="button"
                  onClick={() => setShowGazzettaModal(false)}
                  className="w-full py-2.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-black uppercase"
                >
                  Chiudi Gazzetta
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODALE DI CHIAMATA AL VAR */}
        {varModalBeer && (
          <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-slate-900 border border-red-500/50 rounded-2xl max-w-sm w-full p-4 space-y-3.5 shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                <h3 className="text-xs font-black uppercase text-red-400 flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4" /> Chiamata VAR: {varModalBeer.playerName}
                </h3>
                <span className="text-[10px] font-mono bg-red-500/20 text-red-300 px-2 py-0.5 rounded">
                  Voto {(varModalBeer.varVotes || []).length + 1} di 2
                </span>
              </div>

              <div className="space-y-2">
                {VAR_PENALTY_OPTIONS.map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedPenaltyId(opt.id)}
                    className={`w-full p-3 rounded-xl text-left border transition ${
                      selectedPenaltyId === opt.id
                        ? 'bg-red-500/20 border-red-400 text-white'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    <div className="text-xs font-black text-white">{opt.label}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">{opt.desc}</div>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2">
                <button type="button" onClick={() => setVarModalBeer(null)} className="py-2.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold">
                  Annulla
                </button>
                <button type="button" onClick={handleConfirmVarCall} className="py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase">
                  Conferma VAR
                </button>
              </div>
            </div>
          </div>
        )}

        {/* BARRA NAVIGAZIONE INFERIORE (5 SCHEDE: ORA CON IL CHIOSCO) */}
        <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md bg-slate-950/95 backdrop-blur-md border-t border-slate-800 px-2 py-2 z-40">
        {isChristmasSeason() && <NavSnowBorder />}
         <div className="grid grid-cols-5 gap-1">
            <button
              onClick={() => setActiveTab('classifica')}
              className={`flex flex-col items-center py-1 rounded-xl transition ${activeTab === 'classifica' ? 'text-amber-400 bg-amber-500/10' : 'text-slate-400'}`}
            >
              {isChristmasSeason() ? (
                <ClassificaTreeIcon active={activeTab === 'classifica'} />
              ) : (
                <Trophy className="w-5 h-5" />
              )}
              <span className="text-[9px] font-bold mt-1">Classifica</span>
            </button>
            <button
              onClick={() => setActiveTab('stappa')}
              className={`flex flex-col items-center py-1 rounded-xl transition ${activeTab === 'stappa' ? 'text-amber-400 bg-amber-500/10' : 'text-slate-400'}`}
            >
              {isChristmasSeason() ? (
                <StappaWreathIcon active={activeTab === 'stappa'} />
              ) : (
                <PlusCircle className="w-5 h-5" />
              )}
              <span className="text-[9px] font-bold mt-1">Stappa!</span>
            </button>
            <button
              onClick={() => setActiveTab('var')}
              className={`flex flex-col items-center py-1 rounded-xl relative transition ${activeTab === 'var' ? 'text-amber-400 bg-amber-500/10' : 'text-slate-400'}`}
            >
              {isChristmasSeason() ? (
                <VarBaubleIcon active={activeTab === 'var'} />
              ) : (
                <ShieldAlert className="w-5 h-5" />
              )}
              {(activeLeague.feed || []).length > 0 && (
                <span className="absolute top-0.5 right-3 w-4 h-4 rounded-full bg-red-600 text-white text-[9px] font-black flex items-center justify-center">
                  {(activeLeague.feed || []).length}
                </span>
              )}
              <span className="text-[9px] font-bold mt-1">Sala VAR</span>
            </button>
            <button
              onClick={() => setActiveTab('albo')}
              className={`flex flex-col items-center py-1 rounded-xl transition ${activeTab === 'albo' ? 'text-amber-400 bg-amber-500/10' : 'text-slate-400'}`}
            >
              {isChristmasSeason() ? (
                <AlboBellIcon active={activeTab === 'albo'} />
              ) : (
                <Award className="w-5 h-5" />
              )}
              <span className="text-[9px] font-bold mt-1">Albo d'Oro</span>
            </button>
            {(() => {
              const hasSisalAlert = (activeLeague.sisalChallenges || []).some(ch => {
                if (!ch || !currentUser) return false;
                const isOppTurn = ch.opponentId === currentUser.id && ch.status === 'pending_opponent' && ch.opponentScore == null;
                const isNewlyCompleted = ch.status === 'completed' && ch.completedAtMs && (Date.now() - Number(ch.completedAtMs)) < 12 * 3600000;
                return isOppTurn || isNewlyCompleted;
              });
              return (
                <button
                  onClick={() => setActiveTab('chiosco')}
                  className={`flex flex-col items-center py-1 rounded-xl relative transition ${activeTab === 'chiosco' ? 'text-amber-400 bg-amber-500/10' : 'text-slate-400'}`}
                >
                  {isChristmasSeason() ? (
                    <ChioscoMarketIcon active={activeTab === 'chiosco'} />
                  ) : (
                    <Store className="w-5 h-5" />
                  )}
                  {hasSisalAlert && (
                    <span className="w-2 h-2 rounded-full bg-red-500 absolute top-1 right-3 animate-pulse" />
                  )}
                  <span className="text-[9px] font-bold mt-1">Chiosco</span>
                </button>
              );
            })()}
          </div> 
        </nav>

      </div>
    </div>
  );
}
