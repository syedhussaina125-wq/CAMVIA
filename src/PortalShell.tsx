import type { ReactNode } from 'react'
import { BookOpenText, CreditCard, LayoutDashboard, LogOut, MessageSquareText, UserRound } from 'lucide-react'
import camviaLogo from './assets/camvia-dark-logo.png'
import schoolBuilding from './assets/school-building-reference.png'
import './PortalShell.css'

type PortalTab = {
  id: string
  label: string
  icon: 'profile' | 'card' | 'messages' | 'dashboard' | 'homework'
}

const icons = {
  profile: UserRound,
  card: CreditCard,
  messages: MessageSquareText,
  dashboard: LayoutDashboard,
  homework: BookOpenText,
}

export default function PortalShell({ role, name, school, activeTab, tabs, onTabChange, onLogout, children }: Readonly<{
  role: 'Student' | 'Parent'
  name: string
  school: string
  activeTab: string
  tabs: PortalTab[]
  onTabChange: (tab: string) => void
  onLogout: () => void
  children: ReactNode
}>) {
  const initials = name.trim().slice(0, 1).toUpperCase() || role.slice(0, 1)
  const activeLabel = tabs.find(tab => tab.id === activeTab)?.label ?? 'Dashboard'

  return <div className="family-shell">
    <aside className="family-sidebar">
      <div className="family-brand">
        <img src={camviaLogo} alt="CAMVIA" />
        <p>School Management System</p>
      </div>
      <nav aria-label={`${role} navigation`}>
        {tabs.map(tab => {
          const Icon = icons[tab.icon]
          return <button key={tab.id} type="button" className={activeTab === tab.id ? 'active' : ''} aria-current={activeTab === tab.id ? 'page' : undefined} onClick={() => onTabChange(tab.id)}>
            <Icon size={19} /> {tab.label}
          </button>
        })}
      </nav>
      <div className="family-sidebar-footer">
        <div className="family-sidebar-user"><span>{initials}</span><div><strong>{name || role}</strong><small>{role.toUpperCase()}</small></div></div>
        <button type="button" onClick={onLogout}><LogOut size={18} /> Sign out</button>
      </div>
    </aside>
    <div className="family-main">
      <header className="family-topbar">
        <div><strong>{activeLabel}</strong><span>/</span><span>{school}</span></div>
        <div className="family-topbar-user"><span>{initials}</span><div><strong>{name || role}</strong><small>{role.toUpperCase()}</small></div></div>
      </header>
      <main className="family-content">
        <section className="family-hero">
          <div><span className="family-eyebrow">{role} dashboard</span><h1>{name ? `Welcome, ${name}` : `Welcome to the ${role.toLowerCase()} portal`}</h1><p>{school || 'Your school information'}</p></div>
          <img className="family-hero-image" src={schoolBuilding} alt="" />
        </section>
        {children}
      </main>
    </div>
  </div>
}
