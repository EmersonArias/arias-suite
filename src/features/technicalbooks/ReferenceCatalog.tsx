import { useEffect, useState } from 'react'
import { loadPdfLibraries } from '../../shared/components/reports/loadPdfLibraries'
import { previewPdf } from '../../shared/components/reports/pdfPreview'
import { Link, useSearchParams } from 'react-router-dom'
import MaintenancePamPage from '../maintenance/pages/MaintenancePamPage'
import { useHotelScope } from '../../shared/context/HotelScopeContext'
import { sourceCatalog } from './bookDefinitions'
import { loadBookCatalog, loadPamCatalog, locationPath } from './bookCatalog'
import type { CatalogAsset, CatalogLocation, PamCatalogGroup, PamCatalogMark } from './bookCatalog'

const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
export default function ReferenceCatalog({ mode }: { mode: string }) {
  const [params] = useSearchParams()
  if (mode === 'plan-anual' && params.get('vista') !== 'origen') return <MaintenancePamPage embedded />
  return <OriginalReferenceCatalog mode={mode} />
}
function OriginalReferenceCatalog({ mode }: { mode: string }) {
  const { hotel } = useHotelScope()
  const [query, setQuery] = useState(''), [error, setError] = useState(''), [loading, setLoading] = useState(true)
  const [assets, setAssets] = useState<CatalogAsset[]>([]), [locations, setLocations] = useState<CatalogLocation[]>([])
  const [groups, setGroups] = useState<PamCatalogGroup[]>([]), [marks, setMarks] = useState<PamCatalogMark[]>([])
  const [year, setYear] = useState(0), [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!hotel) return
    let active = true
    setLoading(true)
    Promise.all([loadBookCatalog(hotel.id), loadPamCatalog(hotel.id)]).then(([catalog, pam]) => {
      if (!active) return
      setAssets(catalog.assets); setLocations(catalog.locations); setGroups(pam.groups); setMarks(pam.marks)
      setYear(Math.max(0, ...pam.groups.map(row => row.plan_year))); setError('')
    }).catch(e => { if (active) setError(e.message) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [hotel?.id, attempt])
  const q = query.trim().toLocaleLowerCase('es')
  const visibleAssets = assets.filter(row => row.active && [row.source_id, row.code, row.name, row.plant, row.location, row.maintenance].join(' ').toLocaleLowerCase('es').includes(q))
    .sort((a, b) => (a.source_id ?? Number.MAX_SAFE_INTEGER) - (b.source_id ?? Number.MAX_SAFE_INTEGER) || a.code.localeCompare(b.code))
  const visiblePlans = groups.filter(row => row.plan_year === year && (row.maintenance_name + ' ' + row.source_apparatus_expression).toLocaleLowerCase('es').includes(q)).sort((a, b) => a.source_row - b.source_row)
  const years = [...new Set(groups.map(row => row.plan_year))].sort((a, b) => b - a)
  async function exportReference() {
    try {
      const { jsPDF, autoTable } = await loadPdfLibraries()
      const doc = new jsPDF({orientation: 'landscape', unit: 'mm', format: 'a4'})
      const annual = mode === 'plan-anual'
      const title = annual ? 'R-SSTT-01-01 · Plan anual de mantenimiento ' + year : 'R-SSTT-01-02 · Relación de aparatos'
      doc.setFontSize(15); doc.text(title, 12, 14)
      doc.setFontSize(10); doc.text(hotel?.name || '', 12, 21)
      autoTable(doc, {
        startY: 26, margin: {top: 12, bottom: 14, left: 10, right: 10},
        head: [annual ? ['Trabajo / equipos', ...months] : ['ID', 'Código', 'Denominación', 'Planta', 'Ubicación', 'Mantenimiento']],
        body: annual ? visiblePlans.map(row => [row.maintenance_name + '\nEquipos ' + row.source_apparatus_expression, ...months.map((_, index) => [...new Set(marks.filter(mark => mark.plan_year === year && mark.source_row === row.source_row && mark.month_number === index + 1).map(mark => mark.week_slot + ' · ' + mark.mark_code))].sort().join(' / ') || '—')]) : visibleAssets.map(row => [String(row.source_id ?? '—'), row.code, row.name, row.plant || '—', row.location_id ? locationPath(locations, row.location_id) : row.location || '—', row.maintenance || '—']),
        styles: {fontSize: 7, cellPadding: 1.4, overflow: 'linebreak'},
        headStyles: {fillColor: [23, 62, 89]}, showHead: 'everyPage'
      })
      if (annual) {
        autoTable(doc, {head: [['Código', 'Significado']], body: sourceCatalog.plan.legend.map(row => [row.code, row.label]), styles: {fontSize: 8}, headStyles: {fillColor: [23, 62, 89]}})
      }
      const pages = doc.getNumberOfPages()
      for (let page = 1; page <= pages; page++) { doc.setPage(page); doc.setFontSize(8); doc.text('Arias Suite · ' + page + ' / ' + pages, 12, 202) }
      previewPdf(doc, annual ? 'PAM-' + year + '.pdf' : 'Relacion-aparatos.pdf')
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo generar el PDF.') }
  }
  return <section className="rounded-xl border bg-white p-3">
    <div className="mb-3 flex flex-wrap gap-3"><label className="flex-1 text-sm font-semibold">Buscar trabajo o equipo<input value={query} onChange={e => setQuery(e.target.value)} className="mt-1 block w-full rounded-lg border p-2 text-sm" /></label>
      {mode === 'plan-anual' && <label className="text-sm">Año<select value={year} onChange={e => setYear(Number(e.target.value))} className="mt-1 block rounded-lg border p-2">{years.map(value => <option key={value}>{value}</option>)}</select></label>}
    </div>
    <button type="button" disabled={loading || !!error || !(mode === 'plan-anual' ? visiblePlans.length : visibleAssets.length)} onClick={() => void exportReference()} className="mb-3 rounded-xl bg-sky-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">Previsualizar PDF / Imprimir</button>
    {loading && <p role="status">Cargando el catálogo del hotel…</p>}
    {error && <p role="alert">{error} <button type="button" onClick={() => setAttempt(n => n + 1)}>Reintentar</button></p>}
    <div className="mb-3 flex flex-wrap gap-4 text-xs text-sky-800"><Link to="/maintenance/pam">Volver a la vista operativa del PAM</Link><Link to="/apparatusregistry">Gestionar activos</Link><Link to="/maintenance/structure">Gestionar ubicaciones</Link></div>
    <div className="overflow-x-auto">{mode === 'plan-anual' ? <>
      <table className="w-full min-w-[1100px] text-left text-xs"><caption className="mb-2 text-left font-semibold">Plan anual {year || '—'} · Las posiciones indican las divisiones de cada mes.</caption>
        <thead><tr><th className="p-2">Trabajo / equipos</th>{months.map(month => <th key={month} className="p-2">{month}</th>)}</tr></thead>
        <tbody>{visiblePlans.map(row => <tr key={row.id} className="border-t"><th className="max-w-72 p-2 font-medium">{row.maintenance_name}<span className="mt-1 block text-slate-500">Equipos {row.source_apparatus_expression}</span></th>
          {months.map((month, index) => <td key={month} className="p-2 align-top">{[...new Set(marks.filter(mark => mark.plan_year === year && mark.source_row === row.source_row && mark.month_number === index + 1).map(mark => mark.week_slot + ' · ' + mark.mark_code))].sort().join(' / ') || '—'}</td>)}
        </tr>)}</tbody>
      </table>
      <div className="mt-3 flex flex-wrap gap-3 text-xs">{sourceCatalog.plan.legend.map(row => <span key={row.code}><strong>{row.code}</strong> · {row.label}</span>)}</div>
    </> : <table className="w-full min-w-[700px] text-left text-xs"><thead><tr>{['ID', 'Código', 'Denominación', 'Planta', 'Ubicación', 'Mantenimiento'].map(label => <th key={label} className="p-2">{label}</th>)}</tr></thead><tbody>{visibleAssets.map(row => <tr key={row.id} className="border-t">{[row.source_id, row.code, row.name, row.plant, row.location_id ? locationPath(locations, row.location_id) : row.location, row.maintenance].map((value, index) => <td key={index} className="p-2">{value || '—'}</td>)}</tr>)}</tbody></table>}</div>
  </section>
}
