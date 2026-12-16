import React from 'react';
import { Gift } from 'lucide-react';
import { MyLoyalty } from '../types';
import { loyaltyLine, loyaltyProgress } from '../services/loyalty';
import { getBookingNoun } from '../services/words';

// Tarjeta de lealtad en "Mis reservas": círculos en renglones de 10 y el texto de R2.1 a R2.3. Solo en español.
const LoyaltyCard: React.FC<{ loyalty: MyLoyalty }> = ({ loyalty }) => {
  const progress = loyaltyProgress(loyalty.stamps, loyalty.goal);
  const text = loyaltyLine(progress, loyalty.goal, loyalty.reward, getBookingNoun());
  return (
    <section aria-label="Tarjeta de lealtad" className="bg-slate-900 p-5 rounded-2xl border border-amber-500/40 space-y-4">
      <div className="space-y-2" aria-hidden="true">
        {progress.rows.map((row, i) => (
          <div key={i} className="flex gap-2">
            {row.map((on, j) => (
              <span
                key={j}
                className={`h-6 w-6 rounded-full border-2 ${on ? 'bg-amber-500 border-amber-500' : 'border-slate-600'}`}
              />
            ))}
          </div>
        ))}
      </div>
      <p className="text-slate-200 flex items-start gap-2">
        <Gift size={18} className="text-amber-500 shrink-0 mt-0.5" />
        <span>{text}</span>
      </p>
    </section>
  );
};

export default LoyaltyCard;
