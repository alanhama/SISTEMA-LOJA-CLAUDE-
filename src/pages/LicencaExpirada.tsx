import { useState } from 'react';
import { KeyRound, ShieldAlert } from 'lucide-react';
import { useStore } from '../lib/store';
import { validarChave } from '../lib/licenca';
import { maskCPFCNPJ } from '../lib/format';
import { Field, toast } from '../components/ui';

export default function LicencaExpirada() {
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const [doc, setDoc] = useState(settings.loja.cnpj);
  const [chave, setChave] = useState('');

  const ativar = () => {
    if (!validarChave(doc, chave)) return toast.error('Chave inválida para este CNPJ/CPF.');
    setSettings((s) => ({ ...s, loja: { ...s.loja, cnpj: doc }, licenca: { ...s.licenca, chave: chave.trim().toUpperCase() } }));
    toast.success('Licença ativada com sucesso. Obrigado!');
  };

  return (
    <div className="min-h-full grid place-items-center p-6">
      <div className="card max-w-lg w-full p-8 shadow-pop">
        <div className="h-14 w-14 rounded-2xl bg-amber-500/10 text-amber-800 dark:text-amber-300 grid place-items-center"><ShieldAlert className="h-7 w-7" /></div>
        <h1 className="text-2xl font-extrabold mt-5">Período de avaliação encerrado</h1>
        <p className="text-muted mt-2 text-sm">Seus dados estão salvos e seguros. Para continuar usando o sistema, informe a chave de ativação recebida na compra da licença.</p>
        <div className="space-y-4 mt-6">
          <Field label="CNPJ / CPF cadastrado na licença"><input className="input" value={doc} onChange={(e) => setDoc(maskCPFCNPJ(e.target.value))} /></Field>
          <Field label="Chave de ativação"><input className="input font-mono uppercase" placeholder="CTP-XXXXX-XXXXX-XXXXX-XXXXX" value={chave} onChange={(e) => setChave(e.target.value)} /></Field>
          <button className="btn-primary w-full" onClick={ativar}><KeyRound className="h-4 w-4" /> Ativar licença</button>
        </div>
      </div>
    </div>
  );
}
