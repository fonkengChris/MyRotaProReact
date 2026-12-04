import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth, usePermissions } from '@/hooks/useAuth'
import KeyWorkerAccessOverrides from '@/components/KeyWorkerAccessOverrides'
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import { 
  PlusIcon, 
  PencilIcon, 
  TrashIcon,
  UserPlusIcon,
  MagnifyingGlassIcon,
  FunnelIcon,
  UsersIcon,
  HomeIcon,
  StarIcon,
  XMarkIcon,
  ChevronUpIcon,
  ChevronDownIcon,
  ArrowsUpDownIcon,
  CalendarDaysIcon,
  KeyIcon
} from '@heroicons/react/24/outline'
import { usersApi, homesApi } from '@/lib/api'
import { User, UserRole, Home, CreateUserData, extractHomeId, formatShiftTypeLabel } from '@/types'
import toast from 'react-hot-toast'
import PageHeader from '@/components/common/PageHeader'

interface HomeMultiSelectProps {
  homes: Home[]
  selectedIds: string[]
  onChange: (ids: string[]) => void
  /** When provided, each selected home gets a star toggle to mark it the default. */
  defaultHomeId?: string
  onDefaultChange?: (homeId: string) => void
  emptyMessage?: string
}

/** Searchable checkbox list used to allocate several homes to a staff member at once. */
const HomeMultiSelect: React.FC<HomeMultiSelectProps> = ({
  homes,
  selectedIds,
  onChange,
  defaultHomeId,
  onDefaultChange,
  emptyMessage = 'No homes available'
}) => {
  const [search, setSearch] = useState('')

  const term = search.trim().toLowerCase()
  const visibleHomes = term
    ? homes.filter(home =>
        home.name.toLowerCase().includes(term) ||
        (home.location?.city || '').toLowerCase().includes(term)
      )
    : homes

  const toggleHome = (homeId: string) => {
    if (selectedIds.includes(homeId)) {
      onChange(selectedIds.filter(id => id !== homeId))
      // Un-ticking the starred home leaves the allocation without a default.
      if (onDefaultChange && defaultHomeId === homeId) onDefaultChange('')
    } else {
      onChange([...selectedIds, homeId])
    }
  }

  const allVisibleSelected = visibleHomes.length > 0 && visibleHomes.every(home => selectedIds.includes(home.id))

  const toggleAllVisible = () => {
    if (allVisibleSelected) {
      const visibleIds = visibleHomes.map(home => home.id)
      onChange(selectedIds.filter(id => !visibleIds.includes(id)))
      if (onDefaultChange && defaultHomeId && visibleIds.includes(defaultHomeId)) onDefaultChange('')
    } else {
      const merged = [...selectedIds]
      visibleHomes.forEach(home => {
        if (!merged.includes(home.id)) merged.push(home.id)
      })
      onChange(merged)
    }
  }

  if (homes.length === 0) {
    return (
      <p className="text-sm text-neutral-600 dark:text-neutral-400 text-center py-3">{emptyMessage}</p>
    )
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <MagnifyingGlassIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-neutral-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search homes..."
            className="input pl-9 w-full text-sm"
          />
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={toggleAllVisible}
          className="text-xs h-8 px-2 whitespace-nowrap"
          disabled={visibleHomes.length === 0}
        >
          {allVisibleSelected ? 'Clear all' : 'Select all'}
        </Button>
      </div>

      <div className="max-h-60 overflow-y-auto rounded-md border border-neutral-300 dark:border-neutral-700 divide-y divide-neutral-200 dark:divide-neutral-800">
        {visibleHomes.length === 0 && (
          <p className="text-sm text-neutral-600 dark:text-neutral-400 text-center py-3">
            No homes match "{search.trim()}"
          </p>
        )}
        {visibleHomes.map((home) => {
          const isSelected = selectedIds.includes(home.id)
          const isDefault = defaultHomeId === home.id
          return (
            <div
              key={home.id}
              className={`flex items-center justify-between gap-2 px-3 py-2 ${
                isSelected ? 'bg-primary-50 dark:bg-primary-900/20' : ''
              }`}
            >
              <label className="flex items-center space-x-2 flex-1 min-w-0 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => toggleHome(home.id)}
                  className="h-4 w-4 text-primary-600 dark:text-white focus:ring-primary-500 border-neutral-400 rounded"
                />
                <HomeIcon className="h-4 w-4 text-neutral-500 dark:text-neutral-400 flex-shrink-0" />
                <span className="text-sm text-neutral-950 dark:text-neutral-100 truncate">
                  {home.name}{home.location?.city ? ` - ${home.location.city}` : ''}
                </span>
              </label>
              {onDefaultChange && isSelected && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onDefaultChange(isDefault ? '' : home.id)}
                  className={`text-xs h-6 px-2 flex-shrink-0 ${isDefault ? 'text-yellow-600 border-yellow-400' : ''}`}
                  title={isDefault ? 'Default home (click to unset)' : 'Set as default home'}
                >
                  <StarIcon className="h-3 w-3" />
                </Button>
              )}
            </div>
          )
        })}
      </div>

      <div className="flex items-center justify-between text-xs text-neutral-600 dark:text-neutral-400">
        <span>{selectedIds.length} selected</span>
        {onDefaultChange && (
          <span>{defaultHomeId ? 'Starred home will be the default' : 'Star a home to make it the default'}</span>
        )}
      </div>
    </div>
  )
}

// Starting hourly rate (GBP) a new user gets when none is entered. Mirrors
type StaffSortKey = 'name' | 'role' | 'type'

// Seniority order for role sorting, and contract order for type sorting.
const ROLE_SORT_ORDER: Record<UserRole, number> = {
  admin: 0,
  key_worker: 1,
  senior_staff: 2,
  support_worker: 3,
}
const TYPE_SORT_ORDER: Record<string, number> = { fulltime: 0, parttime: 1, bank: 2 }

// DEFAULT_ROLE_RATES_GBP in the server's utils/payRates.js.
const DEFAULT_ROLE_RATES: Record<UserRole, number> = {
  support_worker: 12.71,
  senior_staff: 14,
  key_worker: 15,
  admin: 14,
}

const StaffManagement: React.FC = () => {
  const { user: currentUser } = useAuth()
  const permissions = usePermissions()
  const queryClient = useQueryClient()
  const isAdmin = currentUser?.role === 'admin'
  const navigate = useNavigate()
  
  const [searchTerm, setSearchTerm] = useState('')
  const [roleFilter, setRoleFilter] = useState<UserRole | 'all'>('all')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all')
  const [typeFilter, setTypeFilter] = useState<'all' | 'fulltime' | 'parttime' | 'bank'>('all')
  const [homeFilter, setHomeFilter] = useState<string>('all')
  const [sortKey, setSortKey] = useState<StaffSortKey>('name')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [selectedUserForHomeAllocation, setSelectedUserForHomeAllocation] = useState<User | null>(null)
  const [showHomeAllocationModal, setShowHomeAllocationModal] = useState(false)
  // Multi-home allocation: tick several homes, optionally star one as the default.
  const [selectedHomeIds, setSelectedHomeIds] = useState<string[]>([])
  const [defaultHomeIdForAllocation, setDefaultHomeIdForAllocation] = useState('')

  // User editing state
  const [selectedUserForEdit, setSelectedUserForEdit] = useState<User | null>(null)
  const [showEditModal, setShowEditModal] = useState(false)
  const [editFormData, setEditFormData] = useState<Partial<User>>({})

  // New-user creation state (admin only — replaces the old public registration page)
  const emptyAddForm = {
    name: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    role: 'support_worker' as UserRole,
    type: 'fulltime' as 'fulltime' | 'parttime' | 'bank',
    annual_leave_entitlement_days: undefined as number | undefined,
    hourly_rate: undefined as number | undefined,
    home_ids: [] as string[],
    default_home_id: '',
  }
  const [showAddModal, setShowAddModal] = useState(false)
  const [addFormData, setAddFormData] = useState(emptyAddForm)

  // Admin password reset (for staff who can't use the emailed reset link)
  const [selectedUserForPasswordReset, setSelectedUserForPasswordReset] = useState<User | null>(null)
  const [temporaryPassword, setTemporaryPassword] = useState('')

  // Fetch staff data
  const { data: staff = [], isLoading } = useQuery({
    queryKey: ['staff', currentUser?.role, currentUser?.default_home_id],
    queryFn: () => {
      // Admin and key_worker can see all users
      if (['admin', 'key_worker'].includes(currentUser?.role || '')) {
        return usersApi.getAll()
      }
      // Senior staff and support workers see users from their default home
      const homeId = extractHomeId(currentUser?.default_home_id)
      return homeId ? usersApi.getAll({ home_id: homeId }) : usersApi.getAll()
    },
    enabled: !!currentUser,
    select: (data) => Array.isArray(data) ? data : []
  })

  // Fetch homes for allocation
  const { data: homes = [] } = useQuery({
    queryKey: ['homes'],
    queryFn: () => homesApi.getAll(),
    enabled: permissions.canViewStaff,
    select: (data) => Array.isArray(data) ? data : []
  })

  // Delete user mutation
  const deleteUserMutation = useMutation({
    mutationFn: (userId: string) => usersApi.delete(userId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['staff'] })
      toast.success('Staff member deleted successfully')
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Failed to delete staff member')
    }
  })

  // Toggle user status mutation
  const toggleStatusMutation = useMutation({
    mutationFn: (userId: string) => usersApi.deactivate(userId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['staff'] })
      toast.success('Staff member status updated')
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Failed to update status')
    }
  })

  const resetPasswordMutation = useMutation({
    mutationFn: ({ userId, newPassword }: { userId: string; newPassword: string }) =>
      usersApi.resetPassword(userId, newPassword),
    onSuccess: (data) => {
      toast.success(data.message || 'Password reset')
      handleClosePasswordResetModal()
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Failed to reset password')
    }
  })

  // Home allocation mutations
  const addHomesMutation = useMutation({
    mutationFn: async ({ userId, homeIds, defaultHomeId }: { userId: string; homeIds: string[]; defaultHomeId: string }) => {
      // One request per home, run in sequence: each one re-reads and saves the whole
      // user document server-side, so parallel requests would overwrite each other.
      const added: string[] = []
      try {
        for (const homeId of homeIds) {
          await usersApi.addHome(userId, { home_id: homeId, is_default: homeId === defaultHomeId })
          added.push(homeId)
        }
      } catch (error: any) {
        // Carry the partial progress so the selection can be pruned.
        error.addedHomeIds = added
        throw error
      }
      return added
    },
    onSuccess: (_result, variables) => {
      toast.success(
        variables.homeIds.length === 1
          ? 'Home added successfully'
          : `${variables.homeIds.length} homes added successfully`
      )
      handleCloseHomeAllocationModal()
    },
    onError: (error: any) => {
      // Keep only the homes that were not allocated, so a retry does not re-send them.
      const added: string[] = error.addedHomeIds || []
      if (added.length > 0) {
        setSelectedHomeIds(prev => prev.filter(id => !added.includes(id)))
        setDefaultHomeIdForAllocation(prev => (added.includes(prev) ? '' : prev))
      }
      const message = error.response?.data?.error || 'Failed to add homes'
      toast.error(added.length > 0 ? `${message} (${added.length} already added)` : message)
    },
    // Partial failures still change data, so always refresh the list.
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['staff'] })
    }
  })

  const removeHomeMutation = useMutation({
    mutationFn: ({ userId, homeId }: { userId: string; homeId: string }) => 
      usersApi.removeHome(userId, homeId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['staff'] })
      toast.success('Home removed successfully')
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Failed to remove home')
    }
  })

  const setDefaultHomeMutation = useMutation({
    mutationFn: ({ userId, homeId }: { userId: string; homeId: string }) => 
      usersApi.setDefaultHome(userId, { home_id: homeId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['staff'] })
      toast.success('Default home updated successfully')
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Failed to update default home')
    }
  })

  // Update user mutation
  const updateUserMutation = useMutation({
    mutationFn: ({ userId, data }: { userId: string; data: Partial<User> }) => 
      usersApi.update(userId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['staff'] })
      toast.success('Staff member updated successfully')
      setShowEditModal(false)
      setSelectedUserForEdit(null)
      setEditFormData({})
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Failed to update staff member')
    }
  })

  // Create user mutation
  const createUserMutation = useMutation({
    mutationFn: async ({ extra_home_ids = [], ...data }: CreateUserData & { extra_home_ids?: string[] }) => {
      // The create endpoint only accepts a single (default) home, so any additional
      // homes are allocated right after the user exists.
      const created = await usersApi.create(data)
      for (const homeId of extra_home_ids) {
        await usersApi.addHome(created.id, { home_id: homeId, is_default: false })
      }
      return created
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['staff'] })
      toast.success('Staff member created successfully')
      setShowAddModal(false)
      setAddFormData(emptyAddForm)
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Failed to create staff member')
    }
  })

  // Filter staff based on search and filters
  const filteredStaff = staff.filter(member => {
    const matchesSearch = member.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         member.email.toLowerCase().includes(searchTerm.toLowerCase())
    const matchesRole = roleFilter === 'all' || member.role === roleFilter
    const matchesStatus = statusFilter === 'all' || 
                         (statusFilter === 'active' && member.is_active) ||
                         (statusFilter === 'inactive' && !member.is_active)
    const matchesType = typeFilter === 'all' || member.type === typeFilter
    const matchesHome = homeFilter === 'all' || 
                       member.homes?.some(home => {
                         const userHomeId = typeof home.home_id === 'string' ? home.home_id : String(home.home_id)
                         return userHomeId === homeFilter
                       })
    
    return matchesSearch && matchesRole && matchesStatus && matchesType && matchesHome
  }).sort((a, b) => {
    const byName = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
    let primary = 0
    if (sortKey === 'role') primary = (ROLE_SORT_ORDER[a.role] ?? 99) - (ROLE_SORT_ORDER[b.role] ?? 99)
    if (sortKey === 'type') primary = (TYPE_SORT_ORDER[a.type] ?? 99) - (TYPE_SORT_ORDER[b.type] ?? 99)
    if (sortKey === 'name') primary = byName
    // Within a role/type group, keep names alphabetical regardless of direction.
    return primary !== 0 ? (sortDir === 'asc' ? primary : -primary) : byName
  })

  // Clicking the active column flips direction; a new column starts ascending.
  const handleSort = (key: StaffSortKey) => {
    if (key === sortKey) {
      setSortDir(prev => (prev === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  const renderSortIcon = (key: StaffSortKey) => {
    if (key !== sortKey) return <ArrowsUpDownIcon className="h-3.5 w-3.5 opacity-40" />
    return sortDir === 'asc'
      ? <ChevronUpIcon className="h-3.5 w-3.5" />
      : <ChevronDownIcon className="h-3.5 w-3.5" />
  }

  const handleDeleteUser = (userId: string, userName: string) => {
    if (window.confirm(`Are you sure you want to delete ${userName}? This action cannot be undone.`)) {
      deleteUserMutation.mutate(userId)
    }
  }

  const handleToggleStatus = (userId: string, currentStatus: boolean) => {
    const action = currentStatus ? 'deactivate' : 'activate'
    if (window.confirm(`Are you sure you want to ${action} this staff member?`)) {
      toggleStatusMutation.mutate(userId)
    }
  }

  const handleOpenPasswordResetModal = (user: User) => {
    setSelectedUserForPasswordReset(user)
    setTemporaryPassword('')
  }

  const handleClosePasswordResetModal = () => {
    setSelectedUserForPasswordReset(null)
    setTemporaryPassword('')
  }

  // Readable temporary password (no 0/O/1/l look-alikes) to read out or text to the person.
  const generateTemporaryPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
    const values = crypto.getRandomValues(new Uint32Array(10))
    setTemporaryPassword(Array.from(values, v => chars[v % chars.length]).join(''))
  }

  const handleResetPassword = () => {
    if (!selectedUserForPasswordReset) return
    if (temporaryPassword.length < 8) {
      toast.error('Temporary password must be at least 8 characters')
      return
    }
    resetPasswordMutation.mutate({ userId: selectedUserForPasswordReset.id, newPassword: temporaryPassword })
  }

  const handleHomeAllocation = (user: User) => {
    setSelectedUserForHomeAllocation(user)
    setSelectedHomeIds([])
    setDefaultHomeIdForAllocation('')
    setShowHomeAllocationModal(true)
  }

  const handleCloseHomeAllocationModal = () => {
    setShowHomeAllocationModal(false)
    setSelectedUserForHomeAllocation(null)
    setSelectedHomeIds([])
    setDefaultHomeIdForAllocation('')
  }

  const handleAddHomes = () => {
    if (!selectedUserForHomeAllocation || selectedHomeIds.length === 0) return

    // A staff member with no homes yet needs a default, so fall back to the first pick.
    const hasExistingHomes = (selectedUserForHomeAllocation.homes?.length || 0) > 0
    const defaultHomeId = defaultHomeIdForAllocation || (hasExistingHomes ? '' : selectedHomeIds[0])

    addHomesMutation.mutate({
      userId: selectedUserForHomeAllocation.id,
      homeIds: selectedHomeIds,
      defaultHomeId
    })
  }

  const handleRemoveHome = (userId: string, homeId: string, userName: string, homeName: string) => {
    if (window.confirm(`Are you sure you want to remove ${userName} from ${homeName}?`)) {
      removeHomeMutation.mutate({ userId, homeId })
    }
  }

  const handleSetDefaultHome = (userId: string, homeId: string) => {
    setDefaultHomeMutation.mutate({ userId, homeId })
  }

  const handleEditUser = (user: User) => {
    setSelectedUserForEdit(user)
    setEditFormData({
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      type: user.type,
      min_hours_per_week: user.min_hours_per_week,
      max_hours_per_week: user.max_hours_per_week,
      annual_leave_entitlement_days: user.annual_leave_entitlement_days,
      // Pay is admin-only; omit it otherwise so the update never touches it.
      ...(isAdmin ? { hourly_rate: user.hourly_rate } : {}),
      skills: user.skills,
      preferred_shift_types: user.preferred_shift_types,
      is_active: user.is_active
    })
    setShowEditModal(true)
  }

  const handleUpdateUser = () => {
    if (!selectedUserForEdit) return
    
    updateUserMutation.mutate({
      userId: selectedUserForEdit.id,
      data: editFormData
    })
  }

  const handleCloseEditModal = () => {
    setShowEditModal(false)
    setSelectedUserForEdit(null)
    setEditFormData({})
  }

  const handleOpenAddModal = () => {
    setAddFormData(emptyAddForm)
    setShowAddModal(true)
  }

  const handleCloseAddModal = () => {
    setShowAddModal(false)
    setAddFormData(emptyAddForm)
  }

  const handleCreateUser = () => {
    const { name, email, phone, password, confirmPassword, role, type, home_ids, default_home_id, annual_leave_entitlement_days, hourly_rate } = addFormData

    if (!name.trim() || !email.trim() || !phone.trim() || !password) {
      toast.error('Name, email, phone and password are required')
      return
    }
    if (password.length < 8) {
      toast.error('Password must be at least 8 characters long')
      return
    }
    if (password !== confirmPassword) {
      toast.error('Passwords do not match')
      return
    }

    const homeIds = role === 'admin' ? [] : home_ids
    const primaryHomeId = homeIds.includes(default_home_id) ? default_home_id : homeIds[0]
    const extraHomeIds = homeIds.filter(id => id !== primaryHomeId)

    createUserMutation.mutate({
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim(),
      password,
      role,
      type,
      // Leave blank to let the server derive the statutory default from the type.
      annual_leave_entitlement_days:
        typeof annual_leave_entitlement_days === 'number' && !Number.isNaN(annual_leave_entitlement_days)
          ? annual_leave_entitlement_days
          : undefined,
      // Leave blank to start them on their role's default rate.
      hourly_rate:
        typeof hourly_rate === 'number' && !Number.isNaN(hourly_rate) ? hourly_rate : undefined,
      // Admins have no home. For everyone else the starred home (or the first one
      // ticked) is created as the default and the rest are added straight after.
      home_id: primaryHomeId || undefined,
      extra_home_ids: extraHomeIds,
    })
  }

  const getRoleBadgeVariant = (role: UserRole) => {
    switch (role) {
      case 'admin': return 'danger'
      case 'key_worker': return 'primary'
      case 'senior_staff': return 'secondary'
      case 'support_worker': return 'success'
      default: return 'secondary'
    }
  }

  const getRoleDisplayName = (role: UserRole) => {
    switch (role) {
      case 'admin': return 'Admin'
      case 'key_worker': return 'Key Worker'
      case 'senior_staff': return 'Senior Staff'
      case 'support_worker': return 'Support Worker'
      default: return role
    }
  }

  const getTypeDisplayName = (type: string) => {
    switch (type) {
      case 'fulltime': return 'Full Time'
      case 'parttime': return 'Part Time'
      case 'bank': return 'Bank'
      default: return type
    }
  }

  const getHomeDisplayName = (homeId: string) => {
    if (!homes) return 'Unknown Home'
    const home = homes.find(h => h.id === homeId)
    return home ? home.name : 'Unknown Home'
  }

  const getUserHomes = (user: User) => {
    if (!user.homes || !homes) return []
    return user.homes.map(userHome => {
      const userHomeId = typeof userHome.home_id === 'string' ? userHome.home_id : String(userHome.home_id)
      const home = homes.find(h => h.id === userHomeId)
      return {
        ...userHome,
        home: home,
        name: home ? `${home.name} - ${home.location.city}` : 'Unknown home'
      }
    })
      .filter(userHome => userHome.home) // Only return homes that exist
      // Same order as the homes list (by service, then name).
      .sort((a, b) => homes.indexOf(a.home!) - homes.indexOf(b.home!))
  }

  const getAvailableHomes = (user: User) => {
    if (!homes) return []
    const userHomeIds = user.homes?.map(h => 
      typeof h.home_id === 'string' ? h.home_id : String(h.home_id)
    ) || []
    return homes.filter(home => !userHomeIds.includes(home.id))
  }

  // Key workers can't manage admins or their own record here, and removing another key
  // worker stays with admins. The server enforces the same rules.
  const canEditMember = (member: User) =>
    !!permissions.canManageUsers && (isAdmin || (member.role !== 'admin' && member.id !== currentUser?.id))
  const canRemoveMember = (member: User) => canEditMember(member) && (isAdmin || member.role !== 'key_worker')

  if (!permissions.canViewStaff) {
    return (
      <div className="text-center py-12">
        <h2 className="text-2xl font-bold text-heading-accent mb-4">Access Denied</h2>
        <p className="text-neutral-600 dark:text-neutral-400">
          You don't have permission to manage staff members.
        </p>
      </div>
    )
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <LoadingSpinner size="lg" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <PageHeader
        title="Staff Management"
        subtitle="Manage staff members, roles, and permissions"
        actions={
          permissions.canManageUsers ? (
            <Button onClick={handleOpenAddModal}>
              <UserPlusIcon className="h-5 w-5 mr-2" />
              Add Staff
            </Button>
          ) : undefined
        }
      />

      {/* Filters and Search */}
      <Card>
        <CardContent className="p-4 sm:p-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 sm:gap-4">
            {/* Search */}
            <div className="relative">
              <MagnifyingGlassIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-neutral-400" />
              <input
                type="text"
                placeholder="Search staff members..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="input pl-10 w-full"
              />
            </div>

            {/* Role Filter */}
            <div>
              <label className="form-label">
                Role
              </label>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as UserRole | 'all')}
                className="input"
              >
                <option value="all">All Roles</option>
                <option value="admin">Admin</option>
                <option value="key_worker">Key Worker</option>
                <option value="senior_staff">Senior Staff</option>
                <option value="support_worker">Support Worker</option>
              </select>
            </div>

            {/* Type Filter */}
            <div>
              <label className="form-label">
                Type
              </label>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'all' | 'fulltime' | 'parttime' | 'bank')}
                className="input"
              >
                <option value="all">All Types</option>
                <option value="fulltime">Full Time</option>
                <option value="parttime">Part Time</option>
                <option value="bank">Bank</option>
              </select>
            </div>

            {/* Home Filter */}
            <div>
              <label className="form-label">
                Home
              </label>
              <select
                value={homeFilter}
                onChange={(e) => setHomeFilter(e.target.value)}
                className="input"
              >
                <option value="all">All Homes ({staff.length || 0})</option>
                {homes.map((home) => {
                  const homeStaffCount = staff.filter(member => 
                    member.homes?.some(h => {
                      const userHomeId = typeof h.home_id === 'string' ? h.home_id : String(h.home_id)
                      return userHomeId === home.id
                    })
                  ).length || 0
                  return (
                    <option key={home.id} value={home.id}>
                      {home.name} ({homeStaffCount})
                    </option>
                  )
                })}
              </select>
            </div>

            {/* Status Filter */}
            <div>
              <label className="form-label">
                Status
              </label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
                className="input"
              >
                <option value="all">All Status</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>

            {/* Sort */}
            <div>
              <label className="form-label">
                Sort by
              </label>
              <div className="flex gap-2">
                <select
                  value={sortKey}
                  onChange={(e) => setSortKey(e.target.value as StaffSortKey)}
                  className="input flex-1 min-w-0"
                >
                  <option value="name">Name (A–Z)</option>
                  <option value="role">Role</option>
                  <option value="type">Type</option>
                </select>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSortDir(prev => (prev === 'asc' ? 'desc' : 'asc'))}
                  title={sortDir === 'asc' ? 'Ascending' : 'Descending'}
                  aria-label={`Sort ${sortDir === 'asc' ? 'ascending' : 'descending'}`}
                  className="px-2 shrink-0"
                >
                  {sortDir === 'asc' ? <ChevronUpIcon className="h-4 w-4" /> : <ChevronDownIcon className="h-4 w-4" />}
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Staff List */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Staff Members</CardTitle>
              <CardDescription>
                {filteredStaff.length} of {staff.length || 0} staff members
                {typeFilter !== 'all' && (
                  <span className="ml-2 text-primary-600 dark:text-white">
                    • {typeFilter === 'fulltime' ? 'Full Time' : 
                       typeFilter === 'parttime' ? 'Part Time' : 
                       typeFilter === 'bank' ? 'Bank' : typeFilter}
                  </span>
                )}
                {homeFilter !== 'all' && homes && (
                  <span className="ml-2 text-primary-600 dark:text-white">
                    • {getHomeDisplayName(homeFilter)}
                  </span>
                )}
              </CardDescription>
            </div>
            <div className="flex items-center space-x-2">
              <FunnelIcon className="h-5 w-5 text-neutral-400" />
              <span className="text-sm text-neutral-500 dark:text-neutral-400">Filtered</span>
              {(searchTerm || roleFilter !== 'all' || typeFilter !== 'all' || homeFilter !== 'all' || statusFilter !== 'all') && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearchTerm('')
                    setRoleFilter('all')
                    setTypeFilter('all')
                    setHomeFilter('all')
                    setStatusFilter('all')
                  }}
                  className="ml-2 text-xs h-6 px-2"
                >
                  Clear Filters
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {filteredStaff.length === 0 ? (
            <div className="text-center py-8">
              <UsersIcon className="mx-auto h-12 w-12 text-neutral-400" />
              <h3 className="mt-2 text-sm font-medium text-neutral-900 dark:text-neutral-100">No staff members found</h3>
              <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
                {searchTerm || roleFilter !== 'all' || statusFilter !== 'all'
                  ? 'Try adjusting your filters'
                  : 'Get started by adding your first staff member'
                }
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Table View */}
              {/* Height is capped to the viewport so the horizontal scrollbar stays on screen
                  for long lists; the header row sticks while scrolling vertically. */}
              <div className="hidden lg:block overflow-auto max-h-[calc(100vh-10rem)] rounded-md border border-neutral-200 dark:border-neutral-800">
              <table className="min-w-full divide-y divide-neutral-300 dark:divide-neutral-700">
                <thead className="bg-neutral-100 dark:bg-neutral-800 sticky top-0 z-10">
                  <tr>
                    {([['name', 'Staff Member'], ['role', 'Role'], ['type', 'Type']] as const).map(([key, label]) => (
                      <th key={key} className="table-header-cell" aria-sort={sortKey === key ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                        <button
                          type="button"
                          onClick={() => handleSort(key)}
                          className="inline-flex items-center gap-1 uppercase tracking-wider hover:text-neutral-900 dark:hover:text-neutral-100"
                        >
                          {label}
                          {renderSortIcon(key)}
                        </button>
                      </th>
                    ))}
                    <th className="table-header-cell">
                      Contact
                    </th>
                    <th className="table-header-cell">
                      Homes
                    </th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-neutral-600 dark:text-neutral-400 uppercase tracking-wider">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white dark:bg-neutral-900 divide-y divide-neutral-300 dark:divide-neutral-700">
                  {filteredStaff.map((member) => (
                    <tr key={member.id} className="hover:bg-neutral-100 dark:hover:bg-neutral-800">
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center">
                          <div className="flex-shrink-0 h-10 w-10">
                            <div className="h-10 w-10 rounded-full bg-primary-600 flex items-center justify-center">
                              <span className="text-sm font-medium text-white">
                                {member.name.charAt(0)}
                              </span>
                            </div>
                          </div>
                          <div className="ml-4">
                            <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                              {member.name}
                            </div>
                            <div className="text-sm text-neutral-600 dark:text-neutral-400">
                              ID: {member.id.slice(-8)}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <Badge variant={getRoleBadgeVariant(member.role)}>
                          {getRoleDisplayName(member.role)}
                        </Badge>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <Badge variant="secondary">
                          {getTypeDisplayName(member.type)}
                        </Badge>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm text-neutral-950 dark:text-neutral-100">{member.email}</div>
                        <div className="text-sm text-neutral-600 dark:text-neutral-400">{member.phone}</div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="space-y-2">
                          {getUserHomes(member).map((userHome) => (
                            <div key={typeof userHome.home_id === 'string' ? userHome.home_id : String(userHome.home_id)} className={`flex items-center justify-between p-3 rounded-md border-l-4 ${
                              userHome.is_default 
                                ? 'bg-primary-50 dark:bg-primary-900/20 border-primary-400' 
                                : 'bg-green-50 dark:bg-green-900/20 border-green-400'
                            }`}>
                              <div className="flex items-center space-x-2">
                                <HomeIcon className={`h-4 w-4 ${
                                  userHome.is_default 
                                    ? 'text-primary-500 dark:text-white' 
                                    : 'text-green-500 dark:text-green-400'
                                }`} />
                                <span className="text-sm text-neutral-950 dark:text-neutral-100">
                                  {userHome.name}
                                </span>
                                {userHome.is_default && (
                                  <StarIcon className="h-4 w-4 text-yellow-500" title="Default home" />
                                )}
                                {permissions.canAllocateHomes && canEditMember(member) && (
                                  <div className="flex space-x-1">
                                    {!userHome.is_default && (
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => handleSetDefaultHome(member.id, typeof userHome.home_id === 'string' ? userHome.home_id : String(userHome.home_id))}
                                        className="text-xs h-6 px-2"
                                        title="Set as default"
                                      >
                                        <StarIcon className="h-3 w-3" />
                                      </Button>
                                    )}
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      onClick={() => handleRemoveHome(member.id, typeof userHome.home_id === 'string' ? userHome.home_id : String(userHome.home_id), member.name, userHome.name)}
                                      className="text-xs h-6 px-2 text-red-600 hover:text-red-700"
                                      title="Remove from home"
                                    >
                                      <TrashIcon className="h-3 w-3" />
                                    </Button>
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                          {getUserHomes(member).length === 0 && (
                            <span className="text-sm text-neutral-600 dark:text-neutral-400">No homes allocated</span>
                          )}
                          {permissions.canAllocateHomes && canEditMember(member) && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleHomeAllocation(member)}
                              className="text-xs h-6 px-2 border-green-300 text-green-700 hover:bg-green-50 dark:border-green-600 dark:text-green-400 dark:hover:bg-green-900/20"
                            >
                              <PlusIcon className="h-3 w-3 mr-1" />
                              Add Homes
                            </Button>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                        <div className="flex items-center justify-end space-x-2">
                          {canEditMember(member) && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 w-8 p-0"
                              onClick={() => handleEditUser(member)}
                              title="Edit"
                            >
                              <PencilIcon className="h-4 w-4" />
                            </Button>
                          )}
                          {permissions.canManageStaffAvailability && canEditMember(member) && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 w-8 p-0"
                              onClick={() => navigate(`/availability?user=${member.id}`)}
                              title="Availability"
                            >
                              <CalendarDaysIcon className="h-4 w-4" />
                            </Button>
                          )}
                          {canRemoveMember(member) && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 w-8 p-0"
                              onClick={() => handleToggleStatus(member.id, member.is_active)}
                              title={member.is_active ? 'Deactivate' : 'Activate'}
                            >
                              {member.is_active ? '🚫' : '✅'}
                            </Button>
                          )}
                          {canRemoveMember(member) && member.id !== currentUser?.id && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 w-8 p-0"
                              onClick={() => handleOpenPasswordResetModal(member)}
                              title="Reset password"
                            >
                              <KeyIcon className="h-4 w-4" />
                            </Button>
                          )}
                          {canRemoveMember(member) && member.id !== currentUser?.id && (
                            <Button
                              variant="danger"
                              size="sm"
                              className="h-8 w-8 p-0"
                              onClick={() => handleDeleteUser(member.id, member.name)}
                              title="Delete"
                            >
                              <TrashIcon className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card View */}
            <div className="lg:hidden space-y-4">
              {filteredStaff.map((member) => (
                <Card key={member.id} className="p-4">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center space-x-3">
                      <div className="h-12 w-12 rounded-full bg-primary-600 flex items-center justify-center flex-shrink-0">
                        <span className="text-sm font-medium text-white">
                          {member.name.charAt(0)}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100 truncate">
                          {member.name}
                        </div>
                        <div className="text-xs text-neutral-600 dark:text-neutral-400">
                          ID: {member.id.slice(-8)}
                        </div>
                        <div className="flex flex-wrap gap-1 mt-1">
                          <Badge variant={getRoleBadgeVariant(member.role)} className="text-xs">
                            {getRoleDisplayName(member.role)}
                          </Badge>
                          <Badge variant="secondary" className="text-xs">
                            {getTypeDisplayName(member.type)}
                          </Badge>
                        </div>
                      </div>
                    </div>
                    <div className="flex space-x-1">
                      {canEditMember(member) && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 w-8 p-0"
                          onClick={() => handleEditUser(member)}
                          title="Edit"
                        >
                          <PencilIcon className="h-4 w-4" />
                        </Button>
                      )}
                      {permissions.canManageStaffAvailability && canEditMember(member) && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 w-8 p-0"
                          onClick={() => navigate(`/availability?user=${member.id}`)}
                          title="Availability"
                        >
                          <CalendarDaysIcon className="h-4 w-4" />
                        </Button>
                      )}
                      {canRemoveMember(member) && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 w-8 p-0"
                          onClick={() => handleToggleStatus(member.id, member.is_active)}
                          title={member.is_active ? 'Deactivate' : 'Activate'}
                        >
                          {member.is_active ? '🚫' : '✅'}
                        </Button>
                      )}
                      {canRemoveMember(member) && member.id !== currentUser?.id && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 w-8 p-0"
                          onClick={() => handleOpenPasswordResetModal(member)}
                          title="Reset password"
                        >
                          <KeyIcon className="h-4 w-4" />
                        </Button>
                      )}
                      {canRemoveMember(member) && member.id !== currentUser?.id && (
                        <Button
                          variant="danger"
                          size="sm"
                          className="h-8 w-8 p-0"
                          onClick={() => handleDeleteUser(member.id, member.name)}
                          title="Delete"
                        >
                          <TrashIcon className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                  
                  {/* Contact Info */}
                  <div className="mt-3 pt-3 border-t border-neutral-200 dark:border-neutral-700">
                    <div className="text-xs text-neutral-950 dark:text-neutral-100">{member.email}</div>
                    <div className="text-xs text-neutral-600 dark:text-neutral-400">{member.phone}</div>
                  </div>

                  {/* Homes */}
                  <div className="mt-3 pt-3 border-t border-neutral-200 dark:border-neutral-700">
                    <div className="text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-2">Homes:</div>
                    <div className="space-y-2">
                      {getUserHomes(member).map((userHome) => (
                        <div key={typeof userHome.home_id === 'string' ? userHome.home_id : String(userHome.home_id)} className={`flex items-center justify-between p-2 rounded-md border-l-4 ${
                          userHome.is_default 
                            ? 'bg-primary-50 dark:bg-primary-900/20 border-primary-400' 
                            : 'bg-green-50 dark:bg-green-900/20 border-green-400'
                        }`}>
                          <div className="flex items-center space-x-2">
                            <HomeIcon className={`h-3 w-3 ${
                              userHome.is_default 
                                ? 'text-primary-500 dark:text-white' 
                                : 'text-green-500 dark:text-green-400'
                            }`} />
                            <span className="text-xs text-neutral-950 dark:text-neutral-100">
                              {userHome.name}
                            </span>
                            {userHome.is_default && (
                              <StarIcon className="h-3 w-3 text-yellow-500" title="Default home" />
                            )}
                          </div>
                          {permissions.canAllocateHomes && canEditMember(member) && (
                            <div className="flex space-x-1">
                              {!userHome.is_default && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleSetDefaultHome(member.id, typeof userHome.home_id === 'string' ? userHome.home_id : String(userHome.home_id))}
                                  className="text-xs h-5 px-1"
                                  title="Set as default"
                                >
                                  <StarIcon className="h-3 w-3" />
                                </Button>
                              )}
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleRemoveHome(member.id, typeof userHome.home_id === 'string' ? userHome.home_id : String(userHome.home_id), member.name, userHome.name)}
                                className="text-xs h-5 px-1"
                                title="Remove home"
                              >
                                <XMarkIcon className="h-3 w-3" />
                              </Button>
                            </div>
                          )}
                        </div>
                      ))}
                      {getUserHomes(member).length === 0 && (
                        <div className="text-xs text-neutral-600 dark:text-neutral-400">
                          No homes allocated
                        </div>
                      )}
                      {permissions.canAllocateHomes && canEditMember(member) && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleHomeAllocation(member)}
                          className="w-full mt-2 text-xs h-6 border-green-300 text-green-700 hover:bg-green-50 dark:border-green-600 dark:text-green-400 dark:hover:bg-green-900/20"
                        >
                          <PlusIcon className="h-3 w-3 mr-1" />
                          Add Homes
                        </Button>
                      )}
                    </div>
                  </div>
                </Card>
              ))}
            </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Enhanced Home Allocation Modal */}
      {showHomeAllocationModal && selectedUserForHomeAllocation && (
        <div className="fixed inset-0 bg-neutral-900/50 overflow-y-auto h-full w-full z-50">
          <div className="relative top-4 sm:top-20 mx-auto p-4 sm:p-6 border border-neutral-300 dark:border-neutral-700 w-[95vw] max-w-[500px] shadow-lg rounded-md bg-white dark:bg-neutral-900">
            <div className="mb-4">
              <h3 className="text-lg font-medium text-neutral-950 dark:text-neutral-100 mb-2">
                Manage Homes for {selectedUserForHomeAllocation.name}
              </h3>
              <div className="flex items-center space-x-4 text-sm text-neutral-700 dark:text-neutral-400">
                <span>Role: <Badge variant={getRoleBadgeVariant(selectedUserForHomeAllocation.role)} className="ml-1">
                  {getRoleDisplayName(selectedUserForHomeAllocation.role)}
                </Badge></span>
                <span>Type: <Badge variant="secondary" className="ml-1">
                  {getTypeDisplayName(selectedUserForHomeAllocation.type)}
                </Badge></span>
              </div>
              <p className="text-sm text-neutral-700 dark:text-neutral-400 mt-2">
                Add new homes or manage existing allocations
              </p>
            </div>

            {/* Current Homes */}
            <div className="mb-6">
              <h4 className="text-sm font-medium text-neutral-800 dark:text-neutral-300 mb-3">Current Homes</h4>
              <div className="space-y-2">
                {getUserHomes(selectedUserForHomeAllocation).map((userHome) => (
                  <div key={typeof userHome.home_id === 'string' ? userHome.home_id : String(userHome.home_id)} className={`flex items-center justify-between p-3 rounded-md border-l-4 ${
                    userHome.is_default 
                      ? 'bg-primary-50 dark:bg-primary-900/20 border-primary-400' 
                      : 'bg-green-50 dark:bg-green-900/20 border-green-400'
                  }`}>
                    <div className="flex items-center space-x-2">
                      <HomeIcon className={`h-4 w-4 ${
                        userHome.is_default 
                          ? 'text-primary-500 dark:text-white' 
                          : 'text-green-500 dark:text-green-400'
                      }`} />
                      <span className="text-sm text-neutral-950 dark:text-neutral-100">{userHome.name}</span>
                      {userHome.is_default && (
                        <Badge variant="success" className="text-xs">Default</Badge>
                      )}
                    </div>
                    <div className="flex space-x-2">
                      {!userHome.is_default && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleSetDefaultHome(selectedUserForHomeAllocation.id, typeof userHome.home_id === 'string' ? userHome.home_id : String(userHome.home_id))}
                          className="text-xs h-6 px-2"
                        >
                          Set Default
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleRemoveHome(selectedUserForHomeAllocation.id, typeof userHome.home_id === 'string' ? userHome.home_id : String(userHome.home_id), selectedUserForHomeAllocation.name, userHome.name)}
                        className="text-xs h-6 px-2 text-red-600 hover:text-red-700"
                      >
                        Remove
                      </Button>
                    </div>
                  </div>
                ))}
                {getUserHomes(selectedUserForHomeAllocation).length === 0 && (
                  <p className="text-sm text-neutral-600 dark:text-neutral-400 text-center py-3">No homes allocated yet</p>
                )}
              </div>
            </div>

            {/* Add New Homes */}
            <div className="mb-6">
              <h4 className="text-sm font-medium text-neutral-800 dark:text-neutral-300 mb-3">
                Add Homes
              </h4>
              <HomeMultiSelect
                homes={getAvailableHomes(selectedUserForHomeAllocation)}
                selectedIds={selectedHomeIds}
                onChange={setSelectedHomeIds}
                defaultHomeId={defaultHomeIdForAllocation}
                onDefaultChange={setDefaultHomeIdForAllocation}
                emptyMessage="This staff member is already allocated to every home"
              />
            </div>

            <div className="flex justify-end space-x-3">
              <Button
                variant="outline"
                onClick={handleCloseHomeAllocationModal}
              >
                Close
              </Button>
              <Button
                variant="primary"
                onClick={handleAddHomes}
                disabled={selectedHomeIds.length === 0 || addHomesMutation.isPending}
              >
                {addHomesMutation.isPending
                  ? `Adding ${selectedHomeIds.length}...`
                  : selectedHomeIds.length > 1
                    ? `Add ${selectedHomeIds.length} Homes`
                    : 'Add Home'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* User Edit Modal */}
      {showEditModal && selectedUserForEdit && (
        <div className="fixed inset-0 bg-neutral-900/50 overflow-y-auto h-full w-full z-50">
          <div className="relative top-4 sm:top-10 mx-auto p-4 sm:p-6 border border-neutral-300 dark:border-neutral-700 w-[95vw] max-w-[600px] shadow-lg rounded-md bg-white dark:bg-neutral-900 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-medium text-neutral-950 dark:text-neutral-100">
                Edit Staff Member: {selectedUserForEdit.name}
              </h3>
              <Button
                variant="outline"
                size="sm"
                className="h-8 w-8 p-0"
                onClick={handleCloseEditModal}
              >
                <XMarkIcon className="h-4 w-4" />
              </Button>
            </div>

            <div className="space-y-6">
              {/* Basic Information */}
              <div>
                <h4 className="text-sm font-medium text-neutral-800 dark:text-neutral-300 mb-3">Basic Information</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <label className="form-label">
                      Name
                    </label>
                    <input
                      type="text"
                      value={editFormData.name || ''}
                      onChange={(e) => setEditFormData(prev => ({ ...prev, name: e.target.value }))}
                      className="input w-full"
                      required
                    />
                  </div>
                  <div>
                    <label className="form-label">
                      Email
                    </label>
                    <input
                      type="email"
                      value={editFormData.email || ''}
                      onChange={(e) => setEditFormData(prev => ({ ...prev, email: e.target.value }))}
                      className="input w-full"
                      required
                    />
                  </div>
                  <div>
                    <label className="form-label">
                      Phone
                    </label>
                    <input
                      type="tel"
                      value={editFormData.phone || ''}
                      onChange={(e) => setEditFormData(prev => ({ ...prev, phone: e.target.value }))}
                      className="input w-full"
                    />
                  </div>
                  <div>
                    <label className="form-label">
                      Status
                    </label>
                    <select
                      value={editFormData.is_active ? 'active' : 'inactive'}
                      onChange={(e) => setEditFormData(prev => ({ ...prev, is_active: e.target.value === 'active' }))}
                      className="input w-full"
                    >
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Role and Type */}
              <div>
                <h4 className="text-sm font-medium text-neutral-800 dark:text-neutral-300 mb-3">Role & Employment</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="form-label">
                      Role
                    </label>
                    <select
                      value={editFormData.role || ''}
                      onChange={(e) => setEditFormData(prev => ({ ...prev, role: e.target.value as UserRole }))}
                      className="input w-full"
                      required
                      disabled={!isAdmin && selectedUserForEdit.role === 'key_worker'}
                    >
                      {(isAdmin || selectedUserForEdit.role === 'key_worker') && (
                        <>
                          {isAdmin && <option value="admin">Admin</option>}
                          <option value="key_worker">Key Worker</option>
                        </>
                      )}
                      <option value="senior_staff">Senior Staff</option>
                      <option value="support_worker">Support Worker</option>
                    </select>
                  </div>
                  <div>
                    <label className="form-label">
                      Employment Type
                    </label>
                    <select
                      value={editFormData.type || ''}
                      onChange={(e) => setEditFormData(prev => ({ ...prev, type: e.target.value as 'fulltime' | 'parttime' | 'bank' }))}
                      className="input w-full"
                      required
                    >
                      <option value="fulltime">Full Time</option>
                      <option value="parttime">Part Time</option>
                      <option value="bank">Bank</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Hours */}
              <div>
                <h4 className="text-sm font-medium text-neutral-800 dark:text-neutral-300 mb-3">Hours Requirements</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="form-label">
                      Minimum Hours per Week
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="168"
                      value={editFormData.min_hours_per_week || 0}
                      onChange={(e) => setEditFormData(prev => ({ ...prev, min_hours_per_week: parseInt(e.target.value) || 0 }))}
                      className="input w-full"
                    />
                  </div>
                  <div>
                    <label className="form-label">
                      Maximum Hours per Week
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="168"
                      value={editFormData.max_hours_per_week || 0}
                      onChange={(e) => setEditFormData(prev => ({ ...prev, max_hours_per_week: parseInt(e.target.value) || 0 }))}
                      className="input w-full"
                    />
                  </div>
                  <div>
                    <label className="form-label">
                      Annual Leave Entitlement (days)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="366"
                      value={editFormData.annual_leave_entitlement_days ?? ''}
                      onChange={(e) => setEditFormData(prev => ({
                        ...prev,
                        annual_leave_entitlement_days: e.target.value === '' ? undefined : parseInt(e.target.value)
                      }))}
                      className="input w-full"
                      placeholder="e.g. 28 (UK statutory full-time)"
                    />
                    <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                      Leave blank to use the statutory default for the employment type (full-time 28, part-time pro-rata).
                    </p>
                  </div>
                  {isAdmin && (
                    <div>
                      <label className="form-label">
                        Hourly Rate (GBP)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        value={editFormData.hourly_rate ?? ''}
                        onChange={(e) => setEditFormData(prev => ({
                          ...prev,
                          hourly_rate: e.target.value === '' ? undefined : parseFloat(e.target.value)
                        }))}
                        className="input w-full"
                        placeholder={editFormData.role ? DEFAULT_ROLE_RATES[editFormData.role].toFixed(2) : ''}
                      />
                      <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                        This person's pay per paid hour, used for payroll.
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Skills */}
              <div>
                <h4 className="text-sm font-medium text-neutral-800 dark:text-neutral-300 mb-3">Skills</h4>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                  {['medication', 'personal_care', 'domestic_support', 'social_support', 'specialist_care', 'long_shift'].map((skill) => (
                    <label key={skill} className="flex items-center space-x-2">
                      <input
                        type="checkbox"
                        checked={editFormData.skills?.includes(skill as any) || false}
                        onChange={(e) => {
                          const currentSkills = editFormData.skills || []
                          if (e.target.checked) {
                            setEditFormData(prev => ({ ...prev, skills: [...currentSkills, skill as any] }))
                          } else {
                            setEditFormData(prev => ({ ...prev, skills: currentSkills.filter(s => s !== skill) }))
                          }
                        }}
                        className="h-4 w-4 text-primary-600 dark:text-white focus:ring-primary-500 border-neutral-400 rounded"
                      />
                      <span className="text-sm text-neutral-800 dark:text-neutral-300 capitalize">
                        {skill.replace('_', ' ')}
                      </span>
                    </label>
                  ))}
                </div>
                <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
                  Long shift: can work shifts over 8 hours (e.g. 12h days). Without it, this person is limited to 8h shifts.
                </p>
              </div>

              {/* Preferred Shift Types */}
              <div>
                <h4 className="text-sm font-medium text-neutral-800 dark:text-neutral-300 mb-3">Preferred Shift Types</h4>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                  {['morning', 'day', 'afternoon', 'evening', 'night-wake', 'night-sleep', 'overtime', 'long_day', 'split'].map((shiftType) => (
                    <label key={shiftType} className="flex items-center space-x-2">
                      <input
                        type="checkbox"
                        checked={editFormData.preferred_shift_types?.includes(shiftType as any) || false}
                        onChange={(e) => {
                          const currentShiftTypes = editFormData.preferred_shift_types || []
                          if (e.target.checked) {
                            setEditFormData(prev => ({ ...prev, preferred_shift_types: [...currentShiftTypes, shiftType as any] }))
                          } else {
                            setEditFormData(prev => ({ ...prev, preferred_shift_types: currentShiftTypes.filter(s => s !== shiftType) }))
                          }
                        }}
                        className="h-4 w-4 text-primary-600 dark:text-white focus:ring-primary-500 border-neutral-400 rounded"
                      />
                      <span className="text-sm text-neutral-800 dark:text-neutral-300">
                        {formatShiftTypeLabel(shiftType)}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            {isAdmin && selectedUserForEdit.role === 'key_worker' && (
              <div className="mt-6">
                <KeyWorkerAccessOverrides key={selectedUserForEdit.id} user={selectedUserForEdit} />
              </div>
            )}

            <div className="flex justify-end space-x-3 mt-6 pt-6 border-t">
              <Button
                variant="outline"
                onClick={handleCloseEditModal}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleUpdateUser}
                disabled={updateUserMutation.isPending}
              >
                {updateUserMutation.isPending ? 'Updating...' : 'Update Staff Member'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Add Staff Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-neutral-900/50 overflow-y-auto h-full w-full z-50">
          <div className="relative top-4 sm:top-10 mx-auto p-4 sm:p-6 border border-neutral-300 dark:border-neutral-700 w-[95vw] max-w-[600px] shadow-lg rounded-md bg-white dark:bg-neutral-900 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-medium text-neutral-950 dark:text-neutral-100">
                Add Staff Member
              </h3>
              <Button
                variant="outline"
                size="sm"
                className="h-8 w-8 p-0"
                onClick={handleCloseAddModal}
              >
                <XMarkIcon className="h-4 w-4" />
              </Button>
            </div>

            <div className="space-y-6">
              {/* Basic Information */}
              <div>
                <h4 className="text-sm font-medium text-neutral-800 dark:text-neutral-300 mb-3">Basic Information</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <label className="form-label">Name</label>
                    <input
                      type="text"
                      value={addFormData.name}
                      onChange={(e) => setAddFormData(prev => ({ ...prev, name: e.target.value }))}
                      className="input w-full"
                      placeholder="John Doe"
                      required
                    />
                  </div>
                  <div>
                    <label className="form-label">Email</label>
                    <input
                      type="email"
                      value={addFormData.email}
                      onChange={(e) => setAddFormData(prev => ({ ...prev, email: e.target.value }))}
                      className="input w-full"
                      placeholder="john@example.com"
                      required
                    />
                  </div>
                  <div>
                    <label className="form-label">Phone</label>
                    <input
                      type="tel"
                      value={addFormData.phone}
                      onChange={(e) => setAddFormData(prev => ({ ...prev, phone: e.target.value }))}
                      className="input w-full"
                      placeholder="+44 123 456 7890"
                      required
                    />
                  </div>
                </div>
              </div>

              {/* Role and Type */}
              <div>
                <h4 className="text-sm font-medium text-neutral-800 dark:text-neutral-300 mb-3">Role & Employment</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <label className="form-label">Role</label>
                    <select
                      value={addFormData.role}
                      onChange={(e) => setAddFormData(prev => {
                        const role = e.target.value as UserRole
                        // Admins are not tied to a home; clear any selection.
                        if (role === 'admin') return { ...prev, role, home_ids: [], default_home_id: '' }
                        return { ...prev, role }
                      })}
                      className="input w-full"
                    >
                      <option value="support_worker">Support Worker</option>
                      <option value="senior_staff">Senior Staff</option>
                      {isAdmin && <option value="key_worker">Key Worker</option>}
                      {isAdmin && <option value="admin">Admin</option>}
                    </select>
                  </div>
                  <div>
                    <label className="form-label">Employment Type</label>
                    <select
                      value={addFormData.type}
                      onChange={(e) => setAddFormData(prev => ({ ...prev, type: e.target.value as 'fulltime' | 'parttime' | 'bank' }))}
                      className="input w-full"
                    >
                      <option value="fulltime">Full Time</option>
                      <option value="parttime">Part Time</option>
                      <option value="bank">Bank</option>
                    </select>
                  </div>
                  <div>
                    <label className="form-label">Annual Leave Entitlement (days)</label>
                    <input
                      type="number"
                      min="0"
                      max="366"
                      value={addFormData.annual_leave_entitlement_days ?? ''}
                      onChange={(e) => setAddFormData(prev => ({
                        ...prev,
                        annual_leave_entitlement_days: e.target.value === '' ? undefined : parseInt(e.target.value)
                      }))}
                      className="input w-full"
                      placeholder="Auto (28 full-time, pro-rata part-time)"
                    />
                    <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                      Leave blank to use the UK statutory default for the employment type.
                    </p>
                  </div>
                  {isAdmin && (
                    <div>
                      <label className="form-label">Hourly Rate (GBP)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        value={addFormData.hourly_rate ?? ''}
                        onChange={(e) => setAddFormData(prev => ({
                          ...prev,
                          hourly_rate: e.target.value === '' ? undefined : parseFloat(e.target.value)
                        }))}
                        className="input w-full"
                        placeholder={`Default ${DEFAULT_ROLE_RATES[addFormData.role].toFixed(2)}`}
                      />
                      <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                        Leave blank to use the current rate for the role.
                      </p>
                    </div>
                  )}
                  {addFormData.role !== 'admin' && (
                    <div className="sm:col-span-2">
                      <label className="form-label">Care Homes (optional)</label>
                      <HomeMultiSelect
                        homes={homes}
                        selectedIds={addFormData.home_ids}
                        onChange={(ids) => setAddFormData(prev => ({
                          ...prev,
                          home_ids: ids,
                          // Drop the default if its home is no longer selected.
                          default_home_id: ids.includes(prev.default_home_id) ? prev.default_home_id : ''
                        }))}
                        defaultHomeId={addFormData.default_home_id}
                        onDefaultChange={(homeId) => setAddFormData(prev => ({ ...prev, default_home_id: homeId }))}
                        emptyMessage="No homes available (allocate later)"
                      />
                      <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                        Select any number of homes, or none to allocate them later.
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Password */}
              <div>
                <h4 className="text-sm font-medium text-neutral-800 dark:text-neutral-300 mb-3">Password</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <label className="form-label">Password</label>
                    <input
                      type="password"
                      value={addFormData.password}
                      onChange={(e) => setAddFormData(prev => ({ ...prev, password: e.target.value }))}
                      className="input w-full"
                      placeholder="At least 8 characters"
                      required
                    />
                  </div>
                  <div>
                    <label className="form-label">Confirm Password</label>
                    <input
                      type="password"
                      value={addFormData.confirmPassword}
                      onChange={(e) => setAddFormData(prev => ({ ...prev, confirmPassword: e.target.value }))}
                      className="input w-full"
                      placeholder="Re-enter password"
                      required
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end space-x-3 mt-6 pt-6 border-t">
              <Button
                variant="outline"
                onClick={handleCloseAddModal}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleCreateUser}
                disabled={createUserMutation.isPending}
              >
                {createUserMutation.isPending ? 'Creating...' : 'Create Staff Member'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Password Reset Modal */}
      {selectedUserForPasswordReset && (
        <div className="fixed inset-0 bg-neutral-900/50 overflow-y-auto h-full w-full z-50">
          <div className="relative top-4 sm:top-20 mx-auto p-4 sm:p-6 border border-neutral-300 dark:border-neutral-700 w-[95vw] max-w-[480px] shadow-lg rounded-md bg-white dark:bg-neutral-900">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-medium text-neutral-950 dark:text-neutral-100">
                Reset Password: {selectedUserForPasswordReset.name}
              </h3>
              <Button
                variant="outline"
                size="sm"
                className="h-8 w-8 p-0"
                onClick={handleClosePasswordResetModal}
              >
                <XMarkIcon className="h-4 w-4" />
              </Button>
            </div>

            <p className="text-sm text-neutral-600 dark:text-neutral-400 mb-4">
              Set a temporary password and share it with {selectedUserForPasswordReset.name} directly. They will be
              asked to choose their own password when they next sign in, and will be signed out of any other devices.
            </p>

            <label htmlFor="temporaryPassword" className="form-label">
              Temporary password
            </label>
            <div className="mt-1 flex gap-2">
              <input
                id="temporaryPassword"
                type="text"
                autoComplete="off"
                className="input flex-1 font-mono"
                value={temporaryPassword}
                onChange={(e) => setTemporaryPassword(e.target.value)}
                placeholder="At least 8 characters"
              />
              <Button variant="outline" onClick={generateTemporaryPassword}>
                Generate
              </Button>
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <Button variant="outline" onClick={handleClosePasswordResetModal}>
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleResetPassword}
                disabled={resetPasswordMutation.isPending || temporaryPassword.length < 8}
              >
                {resetPasswordMutation.isPending ? 'Resetting...' : 'Reset Password'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default StaffManagement
