import { CATALOG } from './lib/catalog';

// Original artwork: one abstract motif per kind of game. No publisher logos or art.
const MOTIFS: Record<string, React.ReactNode> = {
  shooter: <><circle cx="150" cy="140" r="74" /><circle cx="150" cy="140" r="34" /><path d="M150 40v62M150 178v62M50 140h62M188 140h62" /></>,
  royale: <><circle cx="150" cy="150" r="120" strokeDasharray="14 12" /><circle cx="172" cy="132" r="66" /><circle cx="184" cy="122" r="22" /></>,
  sport: <><circle cx="150" cy="140" r="56" /><path d="M0 140h94M206 140h94M150 0v84M150 196v204M20 330q130-90 260 0" /></>,
  drive: <><path d="M150 90 10 400M150 90l140 310M150 130v34M150 196v54M150 288v80" /><circle cx="150" cy="90" r="52" /></>,
  arena: <><path d="M0 300 300 0M0 400 300 100M40 40h70v70H40zM190 250h70v70h-70z" /><circle cx="150" cy="180" r="30" /></>,
  block: <><path d="M60 90h80v80H60zM140 170h80v80h-80zM60 250h80v80H60zM190 60h60v60h-60z" /></>,
  quest: <><path d="M150 30 250 170 150 310 50 170zM150 30v280M50 170h200" /><circle cx="150" cy="170" r="118" /></>,
  fight: <><path d="M-20 90 210 250M90 30l230 160M-20 220l150 106M40 340 270 60" /></>,
  survive: <><path d="M150 60 270 270H30zM150 120l66 120H84z" /><circle cx="150" cy="196" r="16" /></>
};

export default function GameCover({ name }: { name: string }) {
  return <>
    <svg className="cover-art" viewBox="0 0 300 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">{MOTIFS[CATALOG[name]?.[1] || 'quest']}</svg>
    <b data-no-translate dir="auto">{name}</b>
  </>;
}
