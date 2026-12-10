'use client';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

// UI strings. Non-English strings are first drafts and must be reviewed by native speakers before launch (see docs/localization.md).
const DICT = {
  en: { home: 'Home', games: 'Games', arena: 'Daily Arena', leaderboards: 'Leaderboards', tournaments: 'Tournaments', shows: 'Live Shows', battles: 'Battles', teams: 'Teams', create: 'Create', passport: 'Passport', friends: 'Friends', signin: 'Sign in', signup: 'Sign up', play: 'Play', playNow: 'Play now', search: 'Search games…', premium: 'Premium', store: 'Store', settings: 'Settings', signout: 'Sign out', seeAll: 'See all', heroTitle: 'Play. Compete. Connect.', heroText: 'Instant games, daily challenges, live game shows and friendly battles — free, on any device.' },
  fr: { home: 'Accueil', games: 'Jeux', arena: 'Arène du jour', leaderboards: 'Classements', tournaments: 'Tournois', shows: 'Jeux en direct', battles: 'Duels', teams: 'Équipes', create: 'Créer', passport: 'Passeport', friends: 'Amis', signin: 'Connexion', signup: 'Inscription', play: 'Jouer', playNow: 'Jouer maintenant', search: 'Rechercher des jeux…', premium: 'Premium', store: 'Boutique', settings: 'Paramètres', signout: 'Déconnexion', seeAll: 'Tout voir', heroTitle: 'Jouez. Défiez. Partagez.', heroText: 'Des jeux instantanés, des défis quotidiens, des jeux télévisés en direct et des duels entre amis — gratuitement, sur tous vos appareils.' },
  sw: { home: 'Nyumbani', games: 'Michezo', arena: 'Uwanja wa Leo', leaderboards: 'Viongozi', tournaments: 'Mashindano', shows: 'Maonyesho Mubashara', battles: 'Mapambano', teams: 'Timu', create: 'Unda', passport: 'Pasipoti', friends: 'Marafiki', signin: 'Ingia', signup: 'Jisajili', play: 'Cheza', playNow: 'Cheza sasa', search: 'Tafuta michezo…', premium: 'Premium', store: 'Duka', settings: 'Mipangilio', signout: 'Toka', seeAll: 'Ona yote', heroTitle: 'Cheza. Shindana. Ungana.', heroText: 'Michezo ya papo hapo, changamoto za kila siku, maonyesho mubashara na mapambano na marafiki — bure, kwenye kifaa chochote.' },
  am: { home: 'መነሻ', games: 'ጨዋታዎች', arena: 'የዕለቱ መድረክ', leaderboards: 'የደረጃ ሰሌዳ', tournaments: 'ውድድሮች', shows: 'የቀጥታ ትርዒቶች', battles: 'ግጥሚያዎች', teams: 'ቡድኖች', create: 'ፍጠር', passport: 'ፓስፖርት', friends: 'ጓደኞች', signin: 'ግባ', signup: 'ተመዝገብ', play: 'ተጫወት', playNow: 'አሁን ተጫወት', search: 'ጨዋታ ፈልግ…', premium: 'ፕሪሚየም', store: 'መደብር', settings: 'ቅንብሮች', signout: 'ውጣ', seeAll: 'ሁሉንም እይ', heroTitle: 'ተጫወት። ተወዳደር። ተገናኝ።', heroText: 'ፈጣን ጨዋታዎች፣ የዕለት ፈተናዎች፣ የቀጥታ ትርዒቶች እና ከጓደኞች ጋር ግጥሚያዎች — በነጻ፣ በማንኛውም መሳሪያ።' },
} as const;
export type Lang = keyof typeof DICT;
export const LANGS: { code: Lang; label: string }[] = [{ code: 'en', label: 'English' }, { code: 'fr', label: 'Français' }, { code: 'sw', label: 'Kiswahili' }, { code: 'am', label: 'አማርኛ' }];
type Key = keyof typeof DICT.en;

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void; t: (k: Key) => string }>({ lang: 'en', setLang: () => {}, t: (k) => DICT.en[k] });

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>('en');
  useEffect(() => {
    try {
      const saved = localStorage.getItem('bal_lang') as Lang | null;
      const nav = navigator.language.slice(0, 2) as Lang;
      setLangState(saved && DICT[saved] ? saved : DICT[nav] ? nav : 'en');
    } catch { /* */ }
  }, []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const setLang = (l: Lang) => { setLangState(l); try { localStorage.setItem('bal_lang', l); } catch { /* */ } };
  return <Ctx.Provider value={{ lang, setLang, t: (k) => DICT[lang][k] ?? DICT.en[k] }}>{children}</Ctx.Provider>;
}
export const useT = () => useContext(Ctx);
