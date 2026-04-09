import React, { useState, useEffect, useMemo } from 'react';
import { 
  onAuthStateChanged, 
  signInWithPopup, 
  GoogleAuthProvider, 
  signOut,
  User as FirebaseUser
} from 'firebase/auth';
import { 
  collection, 
  query, 
  onSnapshot, 
  addDoc, 
  updateDoc, 
  doc, 
  serverTimestamp, 
  orderBy,
  setDoc,
  getDoc
} from 'firebase/firestore';
import { 
  Shield, 
  AlertTriangle, 
  CheckCircle, 
  Clock, 
  Plus, 
  LogOut, 
  User, 
  Search,
  ChevronRight,
  Activity,
  LayoutDashboard,
  List,
  BarChart3,
  Settings,
  Globe,
  Server,
  Package,
  Hash
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import ReactECharts from 'echarts-for-react';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { Incident, UserProfile, Severity, IncidentStatus } from './types';

// --- Components ---

const SeverityBadge = ({ severity }: { severity: Severity }) => {
  const colors = {
    low: 'bg-blue-100 text-blue-700 border-blue-200',
    medium: 'bg-yellow-100 text-yellow-700 border-yellow-200',
    high: 'bg-orange-100 text-orange-700 border-orange-200',
    critical: 'bg-red-100 text-red-700 border-red-200',
  };
  return (
    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${colors[severity]}`}>
      {severity.toUpperCase()}
    </span>
  );
};

const StatusBadge = ({ status }: { status: IncidentStatus }) => {
  const icons = {
    open: <Clock className="w-3 h-3" />,
    'in-progress': <Activity className="w-3 h-3" />,
    resolved: <CheckCircle className="w-3 h-3" />,
    closed: <Shield className="w-3 h-3" />,
  };
  const colors = {
    open: 'bg-gray-100 text-gray-700 border-gray-200',
    'in-progress': 'bg-indigo-100 text-indigo-700 border-indigo-200',
    resolved: 'bg-green-100 text-green-700 border-green-200',
    closed: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  return (
    <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${colors[status]}`}>
      {icons[status]}
      {status.replace('-', ' ').toUpperCase()}
    </span>
  );
};

type ViewMode = 'dashboard' | 'list';

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [selectedIncident, setSelectedIncident] = useState<Incident | null>(null);
  const [filter, setFilter] = useState<IncidentStatus | 'all'>('all');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('dashboard');

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        const userDoc = doc(db, 'users', firebaseUser.uid);
        try {
          const docSnap = await getDoc(userDoc);
          if (docSnap.exists()) {
            setProfile(docSnap.data() as UserProfile);
          } else {
            const newProfile: UserProfile = {
              uid: firebaseUser.uid,
              name: firebaseUser.displayName || 'Anonymous',
              email: firebaseUser.email || '',
              role: 'reporter',
            };
            await setDoc(userDoc, newProfile);
            setProfile(newProfile);
          }
        } catch (error) {
          console.error("Error fetching profile:", error);
        }
      } else {
        setProfile(null);
      }
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  // Incidents Listener
  useEffect(() => {
    if (!user) {
      setIncidents([]);
      return;
    }

    const q = query(collection(db, 'incidents'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Incident[];
      setIncidents(docs);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'incidents');
    });

    return unsubscribe;
  }, [user]);

  const handleLogin = async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error("Login failed:", error);
    }
  };

  const handleLogout = () => signOut(auth);

  const reportIncident = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user || !profile) return;

    const formData = new FormData(e.currentTarget);
    const ticketCode = `TKT-${Math.floor(1000 + Math.random() * 9000)}`;
    
    const newIncident = {
      ticketCode,
      title: formData.get('title') as string,
      description: formData.get('description') as string,
      severity: formData.get('severity') as Severity,
      status: 'open' as IncidentStatus,
      source: formData.get('source') as string,
      destination: formData.get('destination') as string,
      packetInfo: formData.get('packetInfo') as string,
      reporterId: user.uid,
      reporterName: profile.name,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await addDoc(collection(db, 'incidents'), newIncident);
      setShowForm(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'incidents');
    }
  };

  const updateIncidentStatus = async (id: string, newStatus: IncidentStatus) => {
    const incidentDoc = doc(db, 'incidents', id);
    try {
      await updateDoc(incidentDoc, {
        status: newStatus,
        updatedAt: serverTimestamp(),
        ...(newStatus === 'in-progress' && profile?.role !== 'reporter' ? {
          analystId: user?.uid,
          analystName: profile?.name
        } : {})
      });
      if (selectedIncident?.id === id) {
        setSelectedIncident(prev => prev ? { ...prev, status: newStatus } : null);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `incidents/${id}`);
    }
  };

  const filteredIncidents = incidents.filter(inc => {
    const matchesFilter = filter === 'all' || inc.status === filter;
    const matchesSearch = inc.title.toLowerCase().includes(search.toLowerCase()) || 
                         inc.ticketCode?.toLowerCase().includes(search.toLowerCase()) ||
                         inc.source?.toLowerCase().includes(search.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  const chartOption = useMemo(() => {
    const counts = {
      low: incidents.filter(i => i.severity === 'low').length,
      medium: incidents.filter(i => i.severity === 'medium').length,
      high: incidents.filter(i => i.severity === 'high').length,
      critical: incidents.filter(i => i.severity === 'critical').length,
    };

    return {
      tooltip: {
        trigger: 'item',
        formatter: '{b}: {c} ({d}%)'
      },
      legend: {
        bottom: '5%',
        left: 'center'
      },
      series: [
        {
          name: 'Sévérité',
          type: 'pie',
          radius: ['40%', '70%'],
          avoidLabelOverlap: false,
          itemStyle: {
            borderRadius: 10,
            borderColor: '#fff',
            borderWidth: 2
          },
          label: {
            show: false,
            position: 'center'
          },
          emphasis: {
            label: {
              show: true,
              fontSize: 20,
              fontWeight: 'bold'
            }
          },
          labelLine: {
            show: false
          },
          data: [
            { value: counts.low, name: 'Faible', itemStyle: { color: '#60a5fa' } },
            { value: counts.medium, name: 'Moyenne', itemStyle: { color: '#facc15' } },
            { value: counts.high, name: 'Haute', itemStyle: { color: '#fb923c' } },
            { value: counts.critical, name: 'Critique', itemStyle: { color: '#f87171' } }
          ]
        }
      ]
    };
  }, [incidents]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900 p-4">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-md w-full bg-white rounded-2xl shadow-2xl p-8 text-center"
        >
          <div className="w-20 h-20 bg-indigo-600 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-lg shadow-indigo-200">
            <Shield className="w-10 h-10 text-white" />
          </div>
          <h1 className="text-3xl font-bold text-slate-900 mb-2">CyberGuard SOC</h1>
          <p className="text-slate-500 mb-8">Plateforme interne de gestion d'incidents de cybersécurité.</p>
          <button 
            onClick={handleLogin}
            className="w-full py-4 px-6 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl transition-all flex items-center justify-center gap-3 shadow-lg shadow-indigo-100"
          >
            <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" className="w-5 h-5" alt="Google" />
            Se connecter avec Google
          </button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex overflow-hidden">
      {/* Sidebar */}
      <aside className="w-64 bg-slate-900 text-slate-300 flex flex-col hidden md:flex">
        <div className="p-6 flex items-center gap-3 border-b border-slate-800">
          <div className="bg-indigo-600 p-1.5 rounded-lg">
            <Shield className="w-6 h-6 text-white" />
          </div>
          <span className="text-xl font-bold text-white tracking-tight">CyberGuard</span>
        </div>
        
        <nav className="flex-1 p-4 space-y-2">
          <button 
            onClick={() => setViewMode('dashboard')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${viewMode === 'dashboard' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-900/20' : 'hover:bg-slate-800'}`}
          >
            <LayoutDashboard className="w-5 h-5" />
            Tableau de bord
          </button>
          <button 
            onClick={() => setViewMode('list')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${viewMode === 'list' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-900/20' : 'hover:bg-slate-800'}`}
          >
            <List className="w-5 h-5" />
            Liste des incidents
          </button>
          <div className="pt-4 pb-2 px-4 text-[10px] font-bold text-slate-500 uppercase tracking-widest">Administration</div>
          <button className="w-full flex items-center gap-3 px-4 py-3 rounded-xl hover:bg-slate-800 transition-all">
            <User className="w-5 h-5" />
            Analystes
          </button>
          <button className="w-full flex items-center gap-3 px-4 py-3 rounded-xl hover:bg-slate-800 transition-all">
            <Settings className="w-5 h-5" />
            Paramètres
          </button>
        </nav>

        <div className="p-4 border-t border-slate-800">
          <div className="flex items-center gap-3 p-2 rounded-xl bg-slate-800/50">
            <div className="w-8 h-8 rounded-full bg-indigo-500 flex items-center justify-center text-white font-bold">
              {profile?.name.charAt(0)}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-white truncate">{profile?.name}</p>
              <p className="text-[10px] text-slate-500 uppercase">{profile?.role}</p>
            </div>
            <button onClick={handleLogout} className="text-slate-500 hover:text-red-400 transition-colors">
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top Header */}
        <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-8 flex-shrink-0">
          <div className="flex items-center gap-4">
            <h2 className="text-lg font-bold text-slate-900">
              {viewMode === 'dashboard' ? 'Tableau de bord' : 'Liste des incidents'}
            </h2>
          </div>
          <div className="flex items-center gap-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input 
                type="text" 
                placeholder="Rechercher..."
                className="pl-10 pr-4 py-2 bg-slate-100 border-transparent rounded-xl text-sm focus:bg-white focus:ring-2 focus:ring-indigo-500 transition-all w-64"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <button 
              onClick={() => setShowForm(true)}
              className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition-all shadow-lg shadow-indigo-100"
            >
              <Plus className="w-4 h-4" /> Signaler
            </button>
          </div>
        </header>

        {/* Scrollable Content */}
        <main className="flex-1 overflow-y-auto p-8 bg-slate-50">
          {viewMode === 'dashboard' ? (
            <div className="space-y-8">
              {/* Stats Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {[
                  { label: 'Total Incidents', value: incidents.length, icon: Shield, color: 'indigo' },
                  { label: 'En cours', value: incidents.filter(i => i.status === 'in-progress').length, icon: Activity, color: 'blue' },
                  { label: 'Critiques', value: incidents.filter(i => i.severity === 'critical').length, icon: AlertTriangle, color: 'red' },
                  { label: 'Résolus', value: incidents.filter(i => i.status === 'resolved').length, icon: CheckCircle, color: 'green' },
                ].map((stat, i) => (
                  <motion.div 
                    key={i}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.1 }}
                    className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4"
                  >
                    <div className={`p-3 rounded-xl bg-${stat.color}-50 text-${stat.color}-600`}>
                      <stat.icon className="w-6 h-6" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">{stat.label}</p>
                      <p className="text-2xl font-black text-slate-900">{stat.value}</p>
                    </div>
                  </motion.div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Chart Section */}
                <div className="lg:col-span-1 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
                  <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-6">Répartition par Sévérité</h3>
                  <div className="h-64">
                    <ReactECharts option={chartOption} style={{ height: '100%' }} />
                  </div>
                </div>

                {/* Recent Activity Section */}
                <div className="lg:col-span-2 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
                  <div className="flex items-center justify-between mb-6">
                    <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">Dernières Alertes</h3>
                    <button onClick={() => setViewMode('list')} className="text-xs font-bold text-indigo-600 hover:underline">Voir tout</button>
                  </div>
                  <div className="space-y-4">
                    {incidents.slice(0, 5).map((inc) => (
                      <div 
                        key={inc.id} 
                        onClick={() => setSelectedIncident(inc)}
                        className="flex items-center gap-4 p-3 rounded-xl hover:bg-slate-50 transition-colors cursor-pointer border border-transparent hover:border-slate-100"
                      >
                        <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${inc.severity === 'critical' ? 'bg-red-50 text-red-600' : 'bg-slate-100 text-slate-600'}`}>
                          <AlertTriangle className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-slate-900 truncate">{inc.title}</p>
                          <p className="text-xs text-slate-500">{inc.ticketCode} • {inc.source}</p>
                        </div>
                        <SeverityBadge severity={inc.severity} />
                        <StatusBadge status={inc.status} />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* List View (Table) */
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-widest">Ticket</th>
                      <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-widest">Sujet</th>
                      <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-widest">Source / Dest</th>
                      <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-widest">Paquet</th>
                      <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-widest">Sévérité</th>
                      <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-widest">Statut</th>
                      <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-widest">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredIncidents.map((inc) => (
                      <tr 
                        key={inc.id} 
                        onClick={() => setSelectedIncident(inc)}
                        className="hover:bg-slate-50 transition-colors cursor-pointer group"
                      >
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className="text-xs font-mono font-bold text-indigo-600">{inc.ticketCode}</span>
                        </td>
                        <td className="px-6 py-4">
                          <p className="text-sm font-bold text-slate-900 group-hover:text-indigo-600 transition-colors">{inc.title}</p>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center gap-1.5 text-xs text-slate-600">
                              <Globe className="w-3 h-3 text-slate-400" /> {inc.source}
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-slate-600">
                              <Server className="w-3 h-3 text-slate-400" /> {inc.destination}
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-1.5 text-xs text-slate-500">
                            <Package className="w-3 h-3" /> {inc.packetInfo || 'N/A'}
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <SeverityBadge severity={inc.severity} />
                        </td>
                        <td className="px-6 py-4">
                          <StatusBadge status={inc.status} />
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className="text-xs text-slate-400">{inc.createdAt?.toDate().toLocaleDateString()}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {filteredIncidents.length === 0 && (
                <div className="p-20 text-center text-slate-400">Aucun incident trouvé.</div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Modals */}
      <AnimatePresence>
        {showForm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowForm(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-2xl bg-white rounded-2xl shadow-2xl overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-indigo-600">
                <h2 className="text-xl font-bold text-white">Signaler un Incident</h2>
                <button onClick={() => setShowForm(false)} className="text-white/80 hover:text-white">
                  <Plus className="w-6 h-6 rotate-45" />
                </button>
              </div>
              <form onSubmit={reportIncident} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1.5">Titre de l'incident</label>
                    <input name="title" required type="text" placeholder="Ex: Tentative d'intrusion brute-force" className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1.5">Sévérité</label>
                    <select name="severity" className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none">
                      <option value="low">Faible</option>
                      <option value="medium">Moyenne</option>
                      <option value="high">Haute</option>
                      <option value="critical">Critique</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1.5">Paquet / Info</label>
                    <input name="packetInfo" type="text" placeholder="Ex: TCP/443" className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1.5">Source (IP/Host)</label>
                    <input name="source" required type="text" placeholder="Ex: 192.168.1.45" className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1.5">Destination (IP/Host)</label>
                    <input name="destination" required type="text" placeholder="Ex: SRV-PROD-01" className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1.5">Description détaillée</label>
                  <textarea name="description" required rows={4} placeholder="Détails de l'incident..." className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none resize-none" />
                </div>
                <div className="flex gap-4 pt-4">
                  <button type="button" onClick={() => setShowForm(false)} className="flex-1 py-3 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl transition-all">Annuler</button>
                  <button type="submit" className="flex-1 py-3 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-lg shadow-indigo-100 transition-all">Soumettre</button>
                </div>
              </form>
            </motion.div>
          </div>
        )}

        {selectedIncident && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedIncident(null)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-3xl bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-900 text-white">
                <div className="flex items-center gap-3">
                  <SeverityBadge severity={selectedIncident.severity} />
                  <h2 className="text-xl font-bold truncate max-w-md">{selectedIncident.title}</h2>
                </div>
                <button onClick={() => setSelectedIncident(null)} className="text-white/60 hover:text-white">
                  <Plus className="w-6 h-6 rotate-45" />
                </button>
              </div>
              
              <div className="flex-1 overflow-y-auto p-8 space-y-8">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
                  <div className="space-y-1">
                    <div className="text-slate-400 uppercase text-[10px] font-bold tracking-wider">Ticket ID</div>
                    <div className="font-mono font-bold text-indigo-600">{selectedIncident.ticketCode}</div>
                  </div>
                  <div className="space-y-1">
                    <div className="text-slate-400 uppercase text-[10px] font-bold tracking-wider">Statut</div>
                    <StatusBadge status={selectedIncident.status} />
                  </div>
                  <div className="space-y-1">
                    <div className="text-slate-400 uppercase text-[10px] font-bold tracking-wider">Source</div>
                    <div className="flex items-center gap-1.5 font-medium text-slate-700">
                      <Globe className="w-4 h-4 text-slate-400" /> {selectedIncident.source}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="text-slate-400 uppercase text-[10px] font-bold tracking-wider">Destination</div>
                    <div className="flex items-center gap-1.5 font-medium text-slate-700">
                      <Server className="w-4 h-4 text-slate-400" /> {selectedIncident.destination}
                    </div>
                  </div>
                </div>

                <div className="bg-slate-50 rounded-2xl p-6 border border-slate-100">
                  <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4">Analyse de l'incident</h3>
                  <p className="text-slate-700 leading-relaxed whitespace-pre-wrap">{selectedIncident.description}</p>
                  {selectedIncident.packetInfo && (
                    <div className="mt-4 pt-4 border-t border-slate-200 flex items-center gap-2 text-xs text-slate-500">
                      <Package className="w-4 h-4" /> <b>Paquet:</b> {selectedIncident.packetInfo}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-slate-200 flex items-center justify-center font-bold text-slate-500">
                      {selectedIncident.reporterName.charAt(0)}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-900">{selectedIncident.reporterName}</p>
                      <p className="text-[10px] text-slate-400 uppercase">Rapporteur • {selectedIncident.createdAt?.toDate().toLocaleString()}</p>
                    </div>
                  </div>
                  {selectedIncident.analystName && (
                    <div className="flex items-center gap-3 text-right">
                      <div>
                        <p className="text-xs font-bold text-indigo-600">{selectedIncident.analystName}</p>
                        <p className="text-[10px] text-slate-400 uppercase">Analyste assigné</p>
                      </div>
                      <div className="w-10 h-10 rounded-full bg-indigo-100 flex items-center justify-center font-bold text-indigo-600">
                        {selectedIncident.analystName.charAt(0)}
                      </div>
                    </div>
                  )}
                </div>

                {profile?.role !== 'reporter' && (
                  <div className="space-y-4 pt-4 border-t border-slate-100">
                    <h3 className="text-xs font-bold text-slate-900 uppercase tracking-widest">Actions Analyste</h3>
                    <div className="flex flex-wrap gap-3">
                      {selectedIncident.status === 'open' && (
                        <button onClick={() => updateIncidentStatus(selectedIncident.id, 'in-progress')} className="px-6 py-2.5 bg-indigo-600 text-white rounded-xl font-bold flex items-center gap-2 hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100">
                          <Activity className="w-4 h-4" /> Prendre en charge
                        </button>
                      )}
                      {selectedIncident.status === 'in-progress' && (
                        <button onClick={() => updateIncidentStatus(selectedIncident.id, 'resolved')} className="px-6 py-2.5 bg-green-600 text-white rounded-xl font-bold flex items-center gap-2 hover:bg-green-700 transition-all shadow-lg shadow-green-100">
                          <CheckCircle className="w-4 h-4" /> Résoudre
                        </button>
                      )}
                      {(selectedIncident.status === 'resolved' || selectedIncident.status === 'in-progress') && (
                        <button onClick={() => updateIncidentStatus(selectedIncident.id, 'closed')} className="px-6 py-2.5 bg-slate-800 text-white rounded-xl font-bold flex items-center gap-2 hover:bg-slate-900 transition-all">
                          <Shield className="w-4 h-4" /> Clôturer
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
              
              <div className="px-8 py-4 bg-slate-50 border-t border-slate-100 flex justify-end">
                <button onClick={() => setSelectedIncident(null)} className="px-8 py-2 bg-white border border-slate-200 text-slate-700 font-bold rounded-xl hover:bg-slate-50 transition-all">Fermer</button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
