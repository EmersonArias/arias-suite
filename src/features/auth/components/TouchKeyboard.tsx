import {useState} from 'react'
import {Keyboard,Delete,ArrowUp,Space,X} from 'lucide-react'
const rows=['1234567890','qwertyuiop','asdfghjklñ','zxcvbnm']
const symbols=['@._-+!#$%&','*()=?:;/,','[]{}<>~^|','€¿¡áéíóúü']
type Props={label:string;value:string;onChange:(v:string)=>void;onClose:()=>void;maxLength?:number;multiline?:boolean}
export default function TouchKeyboard({label,value,onChange,onClose,maxLength=512,multiline=false}:Props){
 const [upper,setUpper]=useState(false),[special,setSpecial]=useState(false)
 const keyClass='min-h-[clamp(38px,8vh,64px)] min-w-0 flex-1 touch-manipulation rounded-lg border border-slate-400 bg-white px-1 text-center text-xl font-bold text-slate-900 shadow-sm active:bg-sky-200 sm:text-2xl'
 const append=(key:string)=>{if(value.length+key.length<=maxLength)onChange(value+key)}
 return <section data-workshop-update-hold="true" aria-label="Teclado táctil" className="fixed inset-x-0 bottom-0 z-[100] mx-auto max-w-[1400px] space-y-1 rounded-t-2xl border-2 border-sky-300 bg-sky-50 p-2 shadow-2xl sm:space-y-2 sm:p-3">
 <div className="flex items-center justify-between gap-2"><strong className="flex items-center gap-2 text-base"><Keyboard size={22}/>{label}</strong><button type="button" onClick={onClose} className="min-h-12 rounded-lg border bg-white px-4 font-bold" aria-label="Cerrar teclado"><X size={24} className="inline"/> Ocultar</button></div>
 {(special?symbols:rows).map((row,i)=><div key={i} className="flex gap-1">{Array.from(row).map((key,j)=>{const shown=upper?key.toUpperCase():key;return <button key={j} type="button" className={keyClass} onMouseDown={e=>e.preventDefault()} onClick={()=>append(shown)}>{shown}</button>})}</div>)}
 <div className="flex gap-1"><button type="button" className={keyClass+' text-sm sm:text-base'} aria-pressed={upper} onClick={()=>setUpper(v=>!v)}><ArrowUp size={22} className="mx-auto"/> Mayús</button><button type="button" className={keyClass+' text-sm sm:text-base'} aria-pressed={special} onClick={()=>setSpecial(v=>!v)}>{special?'ABC':'123 / áé'}</button><button type="button" aria-label="Espacio" className={keyClass+' flex-[2]'} onClick={()=>append(' ')}><Space size={24} className="mx-auto"/></button>{multiline&&<button type="button" className={keyClass+' text-sm'} onClick={()=>append('\n')}>Intro</button>}<button type="button" className={keyClass} aria-label="Borrar último carácter" onClick={()=>onChange(Array.from(value).slice(0,-1).join(''))}><Delete size={24} className="mx-auto"/></button></div>
 </section>
}
