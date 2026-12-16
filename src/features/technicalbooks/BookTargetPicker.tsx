import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { BookDefinition, BookEntry } from './types'
import { supabase } from '../../lib/supabase'
import { controlSchedule } from './bookSchedule'
import { catalogTargets, loadBookCatalog, isRoomBook } from './bookCatalog'
import type { BookCatalog, CatalogTarget } from './bookCatalog'

const input = 'mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100'
type Props = { book: BookDefinition; entry: BookEntry; disabled: boolean; records: BookEntry[]; onSelect: (target: CatalogTarget) => void }
export default function BookTargetPicker({ book, entry, disabled, onSelect, records }: Props) {
  const [catalog, setCatalog] = useState<BookCatalog>({ locations: [], assets: [], units: [] })
  const [error, setError] = useState(''), [loading, setLoading] = useState(true)
  const [floor, setFloor] = useState(''), [zone, setZone] = useState(''), [query, setQuery] = useState('')
  const [pumpPlanIds, setPumpPlanIds] = useState<Set<string> | null>(null)
  useEffect(() => {
    if (book.id !== 'bombas') return
    let active = true
    setPumpPlanIds(null)
    supabase.from('technical_book_plan_bindings').select('equipment_id').eq('hotel_id', entry.hotelId).eq('book_id', book.id).then(({ data, error }) => {
      if (active && !error) setPumpPlanIds(new Set((data || []).map(row => String(row.equipment_id))))
    })
    return () => { active = false }
  }, [book.id, entry.hotelId])
  const [onlyPending, setOnlyPending] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    setLoading(true)
    loadBookCatalog(entry.hotelId).then(data => { if (active) { setCatalog(data); setError('') } })
      .catch(e => { if (active) setError(e.message) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [entry.hotelId, attempt])
  const targets = useMemo(() => catalogTargets(catalog, book.id), [catalog, book.id])
  const requestedAsset = new URLSearchParams(globalThis.location?.search || '').get('asset')
  const [limitToAsset,setLimitToAsset]=useState(!!requestedAsset)
  const autoSelected=useRef(false)
  const eligible=targets.filter(t=>!limitToAsset||!requestedAsset||t.assetId===requestedAsset)
  useEffect(()=>{
    if(!requestedAsset||disabled||loading||autoSelected.current||entry.targetKey)return
    const matches=targets.filter(t=>t.assetId===requestedAsset)
    if(matches.length===1){autoSelected.current=true;onSelect(matches[0])}
  },[requestedAsset,disabled,loading,targets,entry.targetKey,onSelect])

  useEffect(() => {
    const room = new URLSearchParams(globalThis.location?.search || '').get('room')
    if (!room || entry.targetKey || disabled) return
    const target = targets.find(row => row.label === room)
    if (target) onSelect(target)
  }, [targets, entry.targetKey, disabled, onSelect])
  const floors = [...new Set(eligible.map(row => row.floor))]
  const zones = [...new Set(eligible.filter(row => !floor || row.floor === floor).map(row => row.path))]
  const visible = eligible.filter(row => (!floor || row.floor === floor) && (!zone || row.path === zone) &&
    (row.label + ' ' + row.path + ' ' + (row.code || '')).toLocaleLowerCase('es').includes(query.trim().toLocaleLowerCase('es')))
  const states = useMemo(() => new Map(targets.map(target => {
    const matches = records.filter(r => r.targetKey === target.key)
    const last = matches.filter(r => r.status === 'FINAL').sort((a,b) => b.date.localeCompare(a.date))[0]
    const draft = matches.some(r => r.status === 'DRAFT')
    const due = !last || controlSchedule(book, {...entry, id: '', asset: target.label, location: target.path, targetKey: target.key, campaignTicketId: undefined, frequency: 'ALL', controlEquipmentIds: undefined}, records).some(s => s.due)
    return [target.key, {last, draft, due}] as const
  })), [targets, records, book, entry])
  const rows = visible.filter(target => !onlyPending || states.get(target.key)?.due)
  if (disabled) return <><p className="text-sm"><strong>{book.assetLabel}</strong><br />{entry.asset}</p><p className="text-sm"><strong>Ubicación</strong><br />{entry.location || '—'}</p></>
  return <div className="grid grid-cols-2 gap-2 sm:col-span-2 xl:col-span-3">
    {requestedAsset&&<div className="col-span-2 rounded-lg bg-sky-50 p-2 text-xs"><strong>Equipo seleccionado en PAM.</strong> {eligible.length===0?'Sin correspondencia exacta en este catálogo; comprueba el equipo antes de registrar.':eligible.length>1?'Selecciona la unidad concreta.':'Se ha localizado el equipo.'} <button type="button" className="font-semibold underline" onClick={()=>{setLimitToAsset(v=>!v);setFloor('');setZone('')}}>{limitToAsset?'Ver catálogo completo':'Volver a equipo PAM'}</button></div>}
    {error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{error} <button type="button" onClick={() => setAttempt(n => n + 1)}>Reintentar</button></p>}
    <label className="text-xs font-semibold text-slate-600">Planta<select className={input} value={floor} onChange={e => { setFloor(e.target.value); setZone('') }}><option value="">Todas las plantas</option>{floors.map(name => <option key={name} value={name}>{name || 'Ámbito del hotel'}</option>)}</select></label>
    {!isRoomBook(book.id) && <label className="text-xs font-semibold text-slate-600">Zona / ubicación<select className={input} value={zone} onChange={e => setZone(e.target.value)}><option value="">Todas las ubicaciones</option>{zones.map(path => <option key={path} value={path}>{path}</option>)}</select></label>}
    {!isRoomBook(book.id) && <label className="text-xs font-semibold text-slate-600">Buscar en el catálogo<input className={input} value={query} onChange={e => setQuery(e.target.value)} placeholder="Número, equipo o ubicación" /></label>}
    <label className="text-xs font-semibold text-slate-600">{book.assetLabel} *<select className={input} value={entry.targetKey || ''} disabled={loading || !!error} onChange={e => { const target = targets.find(row => row.key === e.target.value); if (target) onSelect(target) }}>
      <option value="">{loading ? 'Cargando catálogo…' : 'Seleccionar…'}</option>
      {entry.targetKey && !visible.some(row => row.key === entry.targetKey) && <option value={entry.targetKey}>{entry.asset} · selección actual</option>}
      {visible.map(row => <option key={row.key} value={row.key}>{row.code && !row.label.startsWith(row.code) ? row.code + ' · ' : ''}{row.label} · {row.path}</option>)}
    </select></label>
    {!loading && !error && !targets.length && <p className="text-sm sm:col-span-2">Completa el catálogo para registrar esta revisión.</p>}
    {!loading && !error && <section className="col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-bold">Equipos y ubicaciones de este libro ({targets.length})</h3><label className="text-xs"><input type="checkbox" checked={onlyPending} onChange={e => setOnlyPending(e.target.checked)} /> Solo pendientes según frecuencia</label></div>
      <p className="mt-1 text-xs text-slate-600">Selecciona una fila para abrir su ficha. El estado se calcula con las revisiones finalizadas del libro, no con el estado operativo del equipo.</p>{book.id === 'bombas' && <p className="mt-1 text-xs text-slate-600">El catálogo incluye grupos de bombas y equipos candidatos. Comprueba los grupos sin vinculación PAM antes de incorporarlos al plan; la numeración individual debe coincidir con la placa real.</p>}
      <div className="mt-2 max-h-80 overflow-auto"><table className="w-full text-left text-xs"><thead className="sticky top-0 bg-slate-100"><tr><th className="p-2">Código / equipo</th><th className="p-2">Ubicación</th><th className="p-2">Registro</th></tr></thead><tbody>{rows.map(target => { const state = states.get(target.key); return <tr className="border-t bg-white" key={target.key}><td className="p-2"><button type="button" className="text-left font-semibold text-sky-800 underline" onClick={() => onSelect(target)}>{target.label}</button>{target.code && !target.label.startsWith(target.code) && <span className="block text-slate-500">{target.code}</span>}</td><td className="p-2">{target.path}</td><td className="p-2">{state?.due ? 'Pendiente' : 'Registrado'}{state?.draft ? ' · Borrador' : ''}{state?.last ? ' · ' + state.last.date : ''}{book.id === 'bombas' && pumpPlanIds && <span className="block text-slate-500">{pumpPlanIds.has(target.assetId || '') ? 'Vinculado al PAM' : 'Sin vinculación PAM'}</span>}</td></tr> })}</tbody></table>{!rows.length && <p className="p-3 text-xs">No hay equipos que coincidan con los filtros.</p>}</div>
    </section>}
    <div className="flex flex-wrap gap-4 text-xs text-sky-800 sm:col-span-2"><Link to="/maintenance/structure">Gestionar ubicaciones</Link><Link to="/apparatusregistry">Gestionar activos</Link>{['extintores', 'bie'].includes(book.id) && <Link to={'/registros-tecnicos/catalogo/' + book.id}>Actualizar listado de unidades</Link>}</div>
  </div>
}
