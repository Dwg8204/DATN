import { Headphones, BookOpen, PenLine, Mic, SpellCheck, Layers } from 'lucide-react';

export const SKILLS = {
  GRAMMAR_VOCAB: { key:'grammar', slug:'grammar-vocab', minutes:25, icon:SpellCheck, color:'#59a14f' },
  READING: { key:'reading', slug:'reading', minutes:35, icon:BookOpen, color:'#ca7928' },
  LISTENING: { key:'listening', slug:'listening', minutes:40, icon:Headphones, color:'#4e79a7' },
  WRITING: { key:'writing', slug:'writing', minutes:50, icon:PenLine, color:'#c35159' },
  SPEAKING: { key:'speaking', slug:'speaking', minutes:12, icon:Mic, color:'#39877e' },
  FULL_TEST: { key:'fullTest', slug:'full-test', icon:Layers, color:'#677b9c' },
};
