import React, { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { useAuth, usePermissions } from '@/hooks/useAuth'
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import { 
  PlusIcon,
  EyeIcon,
  DocumentArrowDownIcon,
  CalendarIcon,
  ClockIcon,
  ExclamationTriangleIcon,
  CheckCircleIcon,
  XCircleIcon,
  ArrowPathIcon,
  PencilSquareIcon
} from '@heroicons/react/24/outline'
import { timetablesApi, homesApi, rotasApi } from '@/lib/api'
import { format, parseISO, startOfWeek } from 'date-fns'
import toast from 'react-hot-toast'
import { Timetable, TimetableCreateRequest, timetableStatusLabel, isEditableTimetableDraft } from '@/types'
import TimetableCreateModal from '@/components/TimetableCreateModal'
import TimetableViewModal from '@/components/TimetableViewModal'
import OutreachPdfModal from '@/components/OutreachPdfModal'
import { timetablePdfWeeks } from '@/lib/timetablePdfWeeks'

const Timetables: React.FC = () => {
  const { user, isLoading: authLoading } = useAuth()
  const permissions = usePermissions()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  
  // Modal state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [isViewModalOpen, setIsViewModalOpen] = useState(false)
  const [isOutreachPdfOpen, setIsOutreachPdfOpen] = useState(false)
  const [selectedTimetable, setSelectedTimetable] = useState<Timetable | null>(null)
  /** Optimistically hidden while deleting rotas + timetable; restored on error only */
  const [hiddenTimetableIds, setHiddenTimetableIds] = useState<Set<string>>(() => new Set())

  // Fetch timetables
  const { data: timetables = [], isLoading: timetablesLoading, refetch: refetchTimetables, error: timetablesError } = useQuery({
    queryKey: ['timetables'],
    queryFn: () => timetablesApi.getAll(),
    select: (data) => Array.isArray(data) ? data : [],
    enabled: !!user // Only run query if user is authenticated
  })

  const visibleTimetables = timetables.filter((t) => !hiddenTimetableIds.has(t.id))
  
  // Fetch homes for create modal
  const { data: homes = [] } = useQuery({
    queryKey: ['homes'],
    queryFn: () => homesApi.getAll(),
    select: (data) => Array.isArray(data) ? data : []
  })
  
  // Handle create timetable
  const handleCreateTimetable = async (data: TimetableCreateRequest) => {
    try {
      await timetablesApi.create(data)
      toast.success('Timetable created successfully')
      setIsCreateModalOpen(false)
      queryClient.invalidateQueries({ queryKey: ['timetables'] })
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to create timetable')
    }
  }

  // Handle generate timetable
  const handleGenerateTimetable = async (timetable: Timetable) => {
    try {
      toast.loading('Starting timetable generation...')
      await timetablesApi.generate(timetable.id)
      toast.dismiss()
      toast.success('Timetable generation started. Check status for progress.')
      
      // Start polling for status updates
      pollGenerationStatus(timetable.id)
      
      queryClient.invalidateQueries({ queryKey: ['timetables'] })
    } catch (error: any) {
      toast.dismiss()
      toast.error(error.response?.data?.error || 'Failed to start timetable generation')
    }
  }

  // Poll generation status
  const pollGenerationStatus = async (timetableId: string) => {
    const maxPolls = 60 // Poll for up to 5 minutes (60 * 5 seconds)
    let polls = 0
    
    const poll = async () => {
      try {
        const status = await timetablesApi.getStatus(timetableId)
        
        if (status.status === 'generated') {
          toast.success('Draft timetable generated. Review it in the Rota Editor, then publish to allocate staff.')
          queryClient.invalidateQueries({ queryKey: ['timetables'] })
          return
        } else if (status.status === 'draft' && status.generation_errors.length > 0) {
          toast.error(`Timetable generation failed: ${status.generation_errors[0].error}`)
          queryClient.invalidateQueries({ queryKey: ['timetables'] })
          return
        }
        
        // Continue polling if still generating
        if (status.status === 'generating' && polls < maxPolls) {
          polls++
          setTimeout(poll, 5000) // Poll every 5 seconds
        } else if (polls >= maxPolls) {
          toast.error('Timetable generation is taking longer than expected. Please check manually.')
          queryClient.invalidateQueries({ queryKey: ['timetables'] })
        }
      } catch (error: any) {
        console.error('Error polling generation status:', error)
        
        // Handle specific error cases
        if (error.response?.status === 404) {
          toast.error('Timetable not found. It may have been deleted.')
          return // Stop polling
        } else if (error.response?.status === 403) {
          toast.error('Access denied to timetable.')
          return // Stop polling
        } else {
          toast.error('Error checking generation status')
        }
        queryClient.invalidateQueries({ queryKey: ['timetables'] })
      }
    }
    
    poll()
  }

  // Open the draft's first week in the Rota Editor (the timetable's first home preselected).
  const openDraftInRotaEditor = (timetable: Timetable, weekStartDate?: string) => {
    const weekStart = format(startOfWeek(parseISO(weekStartDate || timetable.start_date), { weekStartsOn: 1 }), 'yyyy-MM-dd')
    const home = getTimetableHomePdfEntries(timetable)[0]?.id
    navigate(`/rota/${weekStart}${home ? `?home=${home}` : ''}`)
  }

  // Discard the generated draft: its draft assignments go and the timetable can be generated again.
  const handleDiscardDraft = async (timetable: Timetable) => {
    if (!window.confirm(`Discard the draft for "${timetable.name}"? Its draft assignments are removed (published assignments are kept) and the timetable goes back to not generated. This cannot be undone.`)) return
    try {
      const result = await timetablesApi.discardDraft(timetable.id)
      setIsViewModalOpen(false)
      toast.success(`Draft discarded (${result.assignments_discarded} assignment(s) removed). You can generate it again.`)
      queryClient.invalidateQueries({ queryKey: ['timetables'] })
      queryClient.invalidateQueries({ queryKey: ['shifts'] })
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to discard draft')
    }
  }

  // Allocate & publish: the draft assignments go live and staff are notified.
  const handlePublishTimetable = async (timetable: Timetable) => {
    if (!window.confirm(`Allocate and publish "${timetable.name}"? Staff will see these shifts on their schedules and be notified.`)) return
    try {
      const result = await timetablesApi.publish(timetable.id)
      toast.success(`Timetable published. ${result.assignments_published ?? 0} assignment(s) allocated and staff notified.`)
      queryClient.invalidateQueries({ queryKey: ['timetables'] })
      queryClient.invalidateQueries({ queryKey: ['shifts'] })
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to publish timetable')
    }
  }

  // Handle archive timetable
  const handleArchiveTimetable = async (timetable: Timetable) => {
    try {
      await timetablesApi.archive(timetable.id)
      toast.success('Timetable archived successfully')
      queryClient.invalidateQueries({ queryKey: ['timetables'] })
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to archive timetable')
    }
  }

  // Handle unarchive timetable
  const handleUnarchiveTimetable = async (timetable: Timetable) => {
    try {
      const restored = await timetablesApi.unarchive(timetable.id)
      toast.success(`Timetable restored as ${timetableStatusLabel(restored).toLowerCase()}`)
      queryClient.invalidateQueries({ queryKey: ['timetables'] })
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to unarchive timetable')
    }
  }

  // Handle delete timetable (server also deletes linked Shift rows from the snapshot)
  const handleDeleteTimetable = async (timetable: Timetable) => {
    if (
      !window.confirm(
        `Delete "${timetable.name}" and all shifts stored for this timetable in the database? This cannot be undone.`
      )
    ) {
      return
    }

    try {
      const result = await timetablesApi.delete(timetable.id)
      const n = result?.shifts_deleted
      toast.success(
        typeof n === 'number'
          ? `Timetable removed (${n} shift${n === 1 ? '' : 's'} deleted)`
          : 'Timetable and linked shifts removed'
      )
      queryClient.invalidateQueries({ queryKey: ['timetables'] })
      queryClient.invalidateQueries({ queryKey: ['shifts'] })
      queryClient.invalidateQueries({ queryKey: ['rota'] })
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to delete timetable')
    }
  }

  const getTimetableHomeIds = (timetable: Timetable): string[] => {
    const rawHomeIds = Array.isArray(timetable.home_ids) ? timetable.home_ids : []
    return rawHomeIds
      .map((home: any) => {
        if (typeof home === 'string') return home
        if (home && typeof home === 'object') {
          return home.id || home._id || String(home)
        }
        return ''
      })
      .filter(Boolean)
  }

  const getTimetableHomePdfEntries = (timetable: Timetable): { id: string; name: string }[] => {
    const raw = Array.isArray(timetable.home_ids) ? timetable.home_ids : []
    return raw
      .map((home: any) => {
        const id =
          typeof home === 'string'
            ? home
            : home && typeof home === 'object'
              ? String(home.id || home._id || '')
              : ''
        const name =
          home && typeof home === 'object' && home.name ? String(home.name) : id ? `Home ${id}` : ''
        return id ? { id, name: name || `Home ${id}` } : null
      })
      .filter((e): e is { id: string; name: string } => e != null)
  }

  const handleDownloadHomePdf = async (timetableId: string, homeId: string, homeLabel: string, week?: number) => {
    try {
      toast.loading(`Preparing PDF (${homeLabel}${week != null ? `, week ${week}` : ''})…`)
      await timetablesApi.downloadHomePdf(timetableId, homeId, week)
      toast.dismiss()
      toast.success('PDF downloaded')
    } catch (error: any) {
      toast.dismiss()
      toast.error(error?.message || error?.response?.data?.error || 'Failed to download PDF')
    }
  }

  const collectRotaIdsForTimetable = async (
    timetable: Timetable,
    homeIds: string[]
  ): Promise<Set<string>> => {
    const rotaIds = new Set<string>()
    for (const week of timetable.weekly_rotas || []) {
      const weekStartDate = String(week.week_start_date).split('T')[0]
      for (const homeId of homeIds) {
        const weekRotas = await rotasApi.getAll({
          home_id: homeId,
          week_start_date: weekStartDate,
          week_end_date: weekStartDate
        })
        ;(weekRotas || []).forEach((r: any) => rotaIds.add(r.id))
      }
    }
    return rotaIds
  }

  const unhideTimetable = (id: string) => {
    setHiddenTimetableIds((prev) => {
      const next = new Set(prev)
      next.delete(id)
      return next
    })
  }

  // Delete rotas (if any), then timetable. No per-shift API calls when no rotas exist.
  const handleDeleteGeneratedRotas = async (timetable: Timetable) => {
    if (
      !window.confirm(
        `Remove "${timetable.name}" and any linked weekly rotas? The timetable will be deleted. This cannot be undone.`
      )
    ) {
      return
    }

    const homeIds = getTimetableHomeIds(timetable)
    if (homeIds.length === 0) {
      toast.error('No homes found on this timetable')
      return
    }

    const tid = timetable.id

    try {
      toast.loading('Checking for linked rotas...')
      const rotaIds = await collectRotaIdsForTimetable(timetable, homeIds)
      toast.dismiss()

      // No rotas: delete timetable only (rota delete would not unassign anything)
      if (rotaIds.size === 0) {
        toast.loading('Deleting timetable...')
        await timetablesApi.delete(tid)
        toast.dismiss()
        toast.success('No linked rotas found. Timetable deleted.')
        if (selectedTimetable?.id === tid) {
          setIsViewModalOpen(false)
          setSelectedTimetable(null)
        }
        queryClient.invalidateQueries({ queryKey: ['timetables'] })
        queryClient.invalidateQueries({ queryKey: ['user-timetables'] })
        return
      }

      // Has rotas: hide immediately, then delete server-side (unassign via rota delete)
      setHiddenTimetableIds((prev) => new Set(prev).add(tid))
      if (selectedTimetable?.id === tid) {
        setIsViewModalOpen(false)
        setSelectedTimetable(null)
      }

      toast.loading('Removing linked rotas and timetable...')

      try {
        let totalUnassigned = 0
        for (const rotaId of rotaIds) {
          const result = await rotasApi.delete(rotaId)
          totalUnassigned += result.shifts_unassigned || 0
        }
        await timetablesApi.delete(tid)
        toast.dismiss()
        toast.success(
          `Deleted ${rotaIds.size} rota(s) (${totalUnassigned} assignments cleared). Timetable removed.`
        )
        unhideTimetable(tid)
        queryClient.invalidateQueries({ queryKey: ['timetables'] })
        queryClient.invalidateQueries({ queryKey: ['rota'] })
        queryClient.invalidateQueries({ queryKey: ['shifts'] })
        queryClient.invalidateQueries({ queryKey: ['user-timetables'] })
      } catch (err: any) {
        toast.dismiss()
        unhideTimetable(tid)
        toast.error(err.response?.data?.error || 'Failed to remove rotas or timetable')
      }
    } catch (error: any) {
      toast.dismiss()
      toast.error(error.response?.data?.error || 'Failed to check rotas or delete timetable')
    }
  }

  // Get status badge variant
  const getStatusBadgeVariant = (status: string) => {
    switch (status) {
      case 'draft': return 'secondary'
      case 'generating': return 'warning'
      case 'generated': return 'primary'
      case 'published': return 'success'
      case 'archived': return 'secondary'
      default: return 'secondary'
    }
  }

  // Get status icon
  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'draft': return <DocumentArrowDownIcon className="h-4 w-4" />
      case 'generating': return <ArrowPathIcon className="h-4 w-4 animate-spin" />
      case 'generated': return <CheckCircleIcon className="h-4 w-4" />
      case 'published': return <CheckCircleIcon className="h-4 w-4" />
      case 'archived': return <XCircleIcon className="h-4 w-4" />
      default: return <DocumentArrowDownIcon className="h-4 w-4" />
    }
  }

  if (authLoading || timetablesLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <LoadingSpinner size="lg" />
      </div>
    )
  }

  if (timetablesError) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-heading-accent">Timetables</h1>
            <p className="text-neutral-700 mt-1">
              Generate and manage immutable multi-week rotas
            </p>
          </div>
        </div>
        
        <Card>
          <CardContent className="p-12 text-center">
            <div className="mx-auto h-16 w-16 text-red-400 mb-4">
              <ExclamationTriangleIcon className="h-16 w-16" />
            </div>
            <h3 className="text-lg font-medium text-neutral-950 dark:text-neutral-100 mb-2">Error Loading Timetables</h3>
            <p className="text-neutral-600 mb-6">
              {timetablesError instanceof Error ? timetablesError.message : 'An unexpected error occurred'}
            </p>
            <Button
              variant="primary"
              size="sm"
              onClick={() => refetchTimetables()}
            >
              <ArrowPathIcon className="h-4 w-4 mr-2" />
              Try Again
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-heading-accent">Timetables</h1>
          <p className="text-neutral-700 mt-1">
            Generate multi-week rotas; published timetables are locked and can be exported per home as PDF.
          </p>
        </div>
        
        <div className="flex space-x-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetchTimetables()}
          >
            <ArrowPathIcon className="h-4 w-4 mr-2" />
            Refresh
          </Button>

          {user?.role === 'admin' && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsOutreachPdfOpen(true)}
            >
              <DocumentArrowDownIcon className="h-4 w-4 mr-2" />
              Outreach PDF
            </Button>
          )}
          
          {permissions.canManageRotas && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setIsCreateModalOpen(true)}
            >
              <PlusIcon className="h-4 w-4 mr-2" />
              Create Timetable
            </Button>
          )}
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <Card>
          <CardContent className="p-4">
            <div className="text-center">
              <p className="text-2xl font-bold text-primary-600">
                {visibleTimetables.filter(t => t.status === 'published').length}
              </p>
              <p className="text-sm text-neutral-700">Published</p>
            </div>
          </CardContent>
        </Card>
        
        <Card>
          <CardContent className="p-4">
            <div className="text-center">
              <p className="text-2xl font-bold text-warning-600">
                {visibleTimetables.filter(t => t.status === 'generating').length}
              </p>
              <p className="text-sm text-neutral-700">Generating</p>
            </div>
          </CardContent>
        </Card>
        
        <Card>
          <CardContent className="p-4">
            <div className="text-center">
              <p className="text-2xl font-bold text-secondary-600">
                {visibleTimetables.filter(t => t.status === 'draft').length}
              </p>
              <p className="text-sm text-neutral-700">Draft</p>
            </div>
          </CardContent>
        </Card>
        
        <Card>
          <CardContent className="p-4">
            <div className="text-center">
              <p className="text-2xl font-bold text-success-600">
                {visibleTimetables.reduce((total, t) => total + t.total_weeks, 0)}
              </p>
              <p className="text-sm text-neutral-700">Total Weeks</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Timetables List */}
      {timetables.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center">
            <div className="mx-auto h-16 w-16 text-neutral-500 mb-4">
              <CalendarIcon className="h-16 w-16" />
            </div>
            <h3 className="text-lg font-medium text-neutral-950 dark:text-neutral-100 mb-2">No Timetables</h3>
            <p className="text-neutral-600 mb-6">
              Create your first timetable to generate immutable multi-week rotas.
            </p>
            {permissions.canManageRotas && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setIsCreateModalOpen(true)}
              >
                <PlusIcon className="h-4 w-4 mr-2" />
                Create Timetable
              </Button>
            )}
          </CardContent>
        </Card>
      ) : visibleTimetables.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center">
            <LoadingSpinner size="lg" />
            <p className="mt-4 text-neutral-700 dark:text-neutral-300">Finishing removal…</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {visibleTimetables.map((timetable) => (
            <Card key={timetable.id} className="hover:shadow-lg transition-shadow">
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <CardTitle className="text-lg">{timetable.name}</CardTitle>
                    <CardDescription className="mt-1">
                      {timetable.description || 'No description'}
                    </CardDescription>
                  </div>
                  <Badge variant={getStatusBadgeVariant(timetable.status)} className="ml-2">
                    {getStatusIcon(timetable.status)}
                    <span className="ml-1">{timetableStatusLabel(timetable)}</span>
                  </Badge>
                </div>
              </CardHeader>
              
              <CardContent>
                <div className="space-y-3">
                  {/* Date Range */}
                  <div className="flex items-center text-sm text-neutral-700">
                    <CalendarIcon className="h-4 w-4 mr-2" />
                    <span>
                      {format(parseISO(timetable.start_date), 'MMM d, yyyy')} - {format(parseISO(timetable.end_date), 'MMM d, yyyy')}
                    </span>
                  </div>
                  
                  {/* Weeks */}
                  <div className="flex items-center text-sm text-neutral-700">
                    <ClockIcon className="h-4 w-4 mr-2" />
                    <span>{timetable.total_weeks} weeks</span>
                  </div>
                  
                  {/* Stats */}
                  <div className="grid grid-cols-3 gap-2 text-sm">
                    <div className="text-center p-2 bg-neutral-100 rounded">
                      <p className="font-semibold text-neutral-950 dark:text-neutral-100">{timetable.total_shifts}</p>
                      <p className="text-neutral-700">Shifts</p>
                    </div>
                    <div className="text-center p-2 bg-neutral-100 rounded">
                      <p className="font-semibold text-neutral-950 dark:text-neutral-100">{(Number(timetable.total_hours) || 0).toFixed(1)}</p>
                      <p className="text-neutral-700">Hours</p>
                    </div>
                    <div className="text-center p-2 bg-neutral-100 rounded">
                      <p className="font-semibold text-neutral-950 dark:text-neutral-100">{timetable.total_assignments}</p>
                      <p className="text-neutral-700">Assignments</p>
                    </div>
                  </div>
                  
                  {/* Conflicts Warning */}
                  {timetable.conflicts_detected > 0 && (
                    <div className="flex items-center text-sm text-red-600 bg-red-50 p-2 rounded">
                      <ExclamationTriangleIcon className="h-4 w-4 mr-2" />
                      <span>{timetable.conflicts_detected} conflicts detected</span>
                    </div>
                  )}
                  
                  {/* Generation Errors */}
                  {timetable.generation_errors.length > 0 && (
                    <div className="flex items-center text-sm text-red-600 bg-red-50 p-2 rounded">
                      <XCircleIcon className="h-4 w-4 mr-2" />
                      <span>{timetable.generation_errors.length} generation errors</span>
                    </div>
                  )}
                  
                  {/* Actions */}
                  <div className="flex flex-col gap-2 pt-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setSelectedTimetable(timetable)
                          setIsViewModalOpen(true)
                        }}
                      >
                        <EyeIcon className="h-4 w-4 mr-1" />
                        View
                      </Button>

                      {permissions.canManageRotas && (
                        <>
                          {timetable.status === 'draft' && (
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => handleGenerateTimetable(timetable)}
                            >
                              <ArrowPathIcon className="h-4 w-4 mr-1" />
                              Generate
                            </Button>
                          )}

                          {isEditableTimetableDraft(timetable) && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => openDraftInRotaEditor(timetable)}
                            >
                              <PencilSquareIcon className="h-4 w-4 mr-1" />
                              Edit draft
                            </Button>
                          )}

                          {isEditableTimetableDraft(timetable) && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleDiscardDraft(timetable)}
                            >
                              Discard draft
                            </Button>
                          )}

                          {timetable.status === 'generated' && (
                            <Button
                              variant="success"
                              size="sm"
                              onClick={() => handlePublishTimetable(timetable)}
                            >
                              <CheckCircleIcon className="h-4 w-4 mr-1" />
                              Allocate &amp; publish
                            </Button>
                          )}

                          {timetable.status === 'published' && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleArchiveTimetable(timetable)}
                            >
                              Archive
                            </Button>
                          )}

                          {timetable.status === 'archived' && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleUnarchiveTimetable(timetable)}
                            >
                              Unarchive
                            </Button>
                          )}

                          {timetable.status === 'draft' && (
                            <Button
                              variant="danger"
                              size="sm"
                              onClick={() => handleDeleteTimetable(timetable)}
                            >
                              Delete
                            </Button>
                          )}

                          {(timetable.status === 'generated' || timetable.status === 'archived') && (
                            <Button
                              variant="danger"
                              size="sm"
                              onClick={() => handleDeleteGeneratedRotas(timetable)}
                            >
                              Delete Rotas
                            </Button>
                          )}
                        </>
                      )}
                    </div>

                    {['generated', 'published', 'archived'].includes(timetable.status) &&
                      getTimetableHomePdfEntries(timetable).length > 0 && (
                        <div className="space-y-1.5 border-t border-neutral-200 dark:border-neutral-600 pt-2">
                          <span className="block text-xs text-neutral-600 dark:text-neutral-400">
                            PDF – one file per home per week
                          </span>
                          {getTimetableHomePdfEntries(timetable).map(({ id, name }) => {
                            const weeks = timetablePdfWeeks(timetable)
                            return (
                              <div key={id} className="flex flex-wrap items-center gap-1">
                                <span
                                  className="text-xs font-medium text-neutral-800 dark:text-neutral-200 mr-1 min-w-0 max-w-[10rem] truncate"
                                  title={name}
                                >
                                  <DocumentArrowDownIcon className="inline h-3.5 w-3.5 mr-1 align-[-2px]" />
                                  {name}
                                </span>
                                {weeks.length > 0 ? (
                                  weeks.map((w) => (
                                    <Button
                                      key={w.number}
                                      variant="outline"
                                      size="sm"
                                      className="text-xs"
                                      title={`${name} – ${w.title}`}
                                      onClick={() => handleDownloadHomePdf(timetable.id, id, name, w.number)}
                                    >
                                      {w.label}
                                    </Button>
                                  )).concat(
                                    weeks.length > 1
                                      ? [
                                          <Button
                                            key="all"
                                            variant="secondary"
                                            size="sm"
                                            className="text-xs"
                                            title={`${name} – all ${weeks.length} weeks in one PDF`}
                                            onClick={() => handleDownloadHomePdf(timetable.id, id, name)}
                                          >
                                            All weeks
                                          </Button>,
                                        ]
                                      : []
                                  )
                                ) : (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="text-xs"
                                    onClick={() => handleDownloadHomePdf(timetable.id, id, name)}
                                  >
                                    Download
                                  </Button>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Modals */}
      {isCreateModalOpen && (
        <TimetableCreateModal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          onSubmit={handleCreateTimetable}
          homes={homes}
        />
      )}
      
      {isViewModalOpen && selectedTimetable && (
        <TimetableViewModal
          isOpen={isViewModalOpen}
          onClose={() => setIsViewModalOpen(false)}
          timetable={selectedTimetable}
          onDeleteRotas={handleDeleteGeneratedRotas}
          onEditDraft={openDraftInRotaEditor}
          onDiscardDraft={handleDiscardDraft}
        />
      )}

      {isOutreachPdfOpen && <OutreachPdfModal onClose={() => setIsOutreachPdfOpen(false)} />}
    </div>
  )
}

export default Timetables
