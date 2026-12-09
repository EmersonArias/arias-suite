import {useState} from 'react'
import {Keyboard,Delete,ArrowUp,Space,X} from 'lucide-react'
const rows=['1234567890','qwertyuiop','asdfghjklñ','zxcvbnm']
const symbols=['@._-+!#$%&','*()=?:;/,','[]{}<>~^|','€¿¡áéíóúü']
type Props={label:string;value:string;onChange:(v:string)=>void;onClose:()=>void}
export default function TouchKeyboard({label,value,onChange,onClose}:Props){
 const [upper,setUpper]=useState(false),[special,setSpecial]=useState(false)
 const keyClass='min-h-12 min-w-0 flex-1 touch-manipulation rounded-lg border border-slate-300 bg-white px-1 text-center font-semibold text-slate-800 shadow-sm active:bg-sky-100'
 const append=(key:string)=>{if(value.length<512)onChange(value+key)}
 return <section aria-label="Teclado táctil" className="space-y-2 rounded-xl border border-sky-200 bg-sky-50 p-2 sm:p-3">
 <div className="flex items-center justify-between gap-2"><strong className="flex items-center gap-2 text-sm"><Keyboard size={18}/>{label}</strong><button type="button" onClick={onClose} className="rounded border bg-white p-2" aria-label="Cerrar teclado"><X size={20}/></button></div>
 {(special?symbols:rows).map((row,i)=><div key={i} className="flex gap-1">{Array.from(row).map((key,j)=>{const shown=upper?key.toUpperCase():key;return <button key={j} type="button" className={keyClass} onMouseDown={e=>e.preventDefault()} onClick={()=>append(shown)}>{shown}</button>})}</div>)}
 <div className="flex gap-1"><button type="button" className={keyClass} aria-pressed={upper} onClick={()=>setUpper(v=>!v)}><ArrowUp size={18} className="mx-auto"/><span className="text-[10px]">Mayús</span></button><button type="button" className={keyClass} aria-pressed={special} onClick={()=>setSpecial(v=>!v)}>{special?'ABC':'123 / #+'}</button><button type="button" aria-label="Espacio" className={keyClass+' flex-[2]'} onClick={()=>append(' ')}><Space size={18} className="mx-auto"/></button><button type="button" className={keyClass} aria-label="Borrar último carácter" onClick={()=>onChange(Array.from(value).slice(0,-1).join(''))}><Delete size={20} className="mx-auto"/></button></div>
 </section>
}
