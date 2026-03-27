import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import {
  Users, Wallet, TrendingUp, Gift, Shield, Crown, Award, Clock,
  Search, Lock, Unlock, Eye, EyeOff, Edit, Trash2, RefreshCw,
  DollarSign, ArrowDownRight, CheckCircle, XCircle, Send, Play, Loader2
} from 'lucide-react';
import { toast } from 'sonner';


export default function AdminDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('overview');
  const [users, setUsers] = useState<any[]>([]);
  const [clubPools, setClubPools] = useState<any[]>([]);
  const [withdrawals, setWithdrawals] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [editUser, setEditUser] = useState<any>(null);
  const [stats, setStats] = useState({ totalUsers: 0, activeUsers: 0, totalIncome: 0, totalWithdrawals: 0 });
  const [loading, setLoading] = useState(false);
  const [cronRunning, setCronRunning] = useState(false);
  const [cronResult, setCronResult] = useState<any>(null);

  const handleRunDailyCron = async () => {
    setCronRunning(true);
    setCronResult(null);
    try {
      const { data, error } = await supabase.functions.invoke('daily-cron-tasks', { body: {} });
      if (error) {
        toast.error('দৈনিক কাজ চালাতে সমস্যা হয়েছে: ' + error.message);
        setCronResult({ success: false, error: error.message });
      } else if (data) {
        setCronResult(data);
        if (data.success) {
          const r = data.results;
          toast.success(
            `দৈনিক কাজ সম্পন্ন! গোল্ড রেফার: ${r.goldReferralDistributed}, বকেয়া: ${r.bakeyaAccumulated}, নিষ্ক্রিয়: ${r.deactivatedUsers}`
          );
          fetchAll();
        } else {
          toast.error('দৈনিক কাজে সমস্যা হয়েছে');
        }
      }
    } catch (e: any) {
      toast.error('দৈনিক কাজ চালাতে সমস্যা: ' + e.message);
      setCronResult({ success: false, error: e.message });
    }
    setCronRunning(false);
  };



  useEffect(() => {
    if (!user || user.role !== 'admin') {
      navigate('/login');
      return;
    }
    fetchAll();
  }, [user]);

  const fetchAll = async () => {
    // Users
    const { data: usersData } = await supabase
      .from('mlm_users')
      .select('*')
      .order('created_at', { ascending: false });
    if (usersData) {
      setUsers(usersData);
      setStats({
        totalUsers: usersData.length,
        activeUsers: usersData.filter(u => u.is_active).length,
        totalIncome: usersData.reduce((s, u) => s + (u.total_income || 0), 0),
        totalWithdrawals: 0,
      });
    }

    // Club pools
    const { data: pools } = await supabase.from('mlm_club_pools').select('*');
    if (pools) setClubPools(pools);

    // Withdrawals
    const { data: wds } = await supabase
      .from('mlm_withdrawals')
      .select('*, user:mlm_users(name, email)')
      .order('created_at', { ascending: false })
      .limit(100);
    if (wds) {
      setWithdrawals(wds);
      setStats(prev => ({ ...prev, totalWithdrawals: wds.reduce((s: number, w: any) => s + (w.net_amount || 0), 0) }));
    }

    // Transactions
    const { data: txns } = await supabase
      .from('mlm_transactions')
      .select('*, user:mlm_users(name)')
      .order('created_at', { ascending: false })
      .limit(100);
    if (txns) setTransactions(txns);

    // Orders
    const { data: ordersData } = await supabase
      .from('ecom_orders')
      .select('*, customer:ecom_customers(name, email)')
      .order('created_at', { ascending: false })
      .limit(50);
    if (ordersData) setOrders(ordersData);
  };

  const handleLockUser = async (userId: string, lock: boolean) => {
    await supabase.from('mlm_users').update({ is_locked: lock }).eq('id', userId);
    toast.success(lock ? 'আইডি লক করা হয়েছে' : 'আইডি আনলক করা হয়েছে');
    fetchAll();
  };

  const handleUpdateUser = async () => {
    if (!editUser) return;
    setLoading(true);
    const { error } = await supabase
      .from('mlm_users')
      .update({
        name: editUser.name,
        email: editUser.email,
        phone: editUser.phone,
        password_hash: editUser.password_hash,
        is_active: editUser.is_active,
        is_locked: editUser.is_locked,
        current_balance: editUser.current_balance,
        is_weekly_club: editUser.is_weekly_club,
        is_insurance_club: editUser.is_insurance_club,
        is_pension_club: editUser.is_pension_club,
        is_shareholder_club: editUser.is_shareholder_club,
        is_daily_club: editUser.is_daily_club,
      })
      .eq('id', editUser.id);

    if (!error) {
      toast.success('ইউজার আপডেট সফল');
      setEditUser(null);
      fetchAll();
    } else {
      toast.error('আপডেট করতে সমস্যা হয়েছে');
    }
    setLoading(false);
  };

  const handleDistributeClub = async (clubType: string) => {
    setLoading(true);
    const pool = clubPools.find(p => p.club_type === clubType);
    if (!pool || pool.total_amount <= 0) {
      toast.error('এই ক্ল্যাবে বন্টনযোগ্য পরিমাণ নেই');
      setLoading(false);
      return;
    }

    // Get eligible members
    let eligibleField = '';
    if (clubType === 'daily_club') eligibleField = 'is_daily_club';
    else if (clubType === 'weekly_club') eligibleField = 'is_weekly_club';
    else if (clubType === 'insurance_club') eligibleField = 'is_insurance_club';
    else if (clubType === 'pension_club') eligibleField = 'is_pension_club';
    else if (clubType === 'shareholder_club') eligibleField = 'is_shareholder_club';

    // For daily club, all active users are eligible
    let query = supabase.from('mlm_users').select('id, current_balance, total_income, name').eq('is_active', true);
    if (clubType !== 'daily_club') {
      query = query.eq(eligibleField, true);
    }

    const { data: members } = await query;
    if (!members || members.length === 0) {
      toast.error('কোন যোগ্য সদস্য নেই');
      setLoading(false);
      return;
    }

    const perMember = Math.floor(pool.total_amount / members.length);
    if (perMember <= 0) {
      toast.error('প্রতি সদস্যে বন্টনযোগ্য পরিমাণ যথেষ্ট নয়');
      setLoading(false);
      return;
    }

    // Distribute
    for (const member of members) {
      await supabase
        .from('mlm_users')
        .update({
          current_balance: (member.current_balance || 0) + perMember,
          total_income: (member.total_income || 0) + perMember,
        })
        .eq('id', member.id);

      await supabase.from('mlm_transactions').insert({
        user_id: member.id,
        type: clubType,
        amount: perMember,
        description: `${clubType.replace('_', ' ')} বোনাস বন্টন`,
      });
    }

    // Reset pool
    await supabase
      .from('mlm_club_pools')
      .update({ total_amount: 0, last_distributed_at: new Date().toISOString() })
      .eq('club_type', clubType);

    toast.success(`${members.length} জন সদস্যকে প্রতি জনে ৳${perMember} বন্টন করা হয়েছে`);
    fetchAll();
    setLoading(false);
  };

  const handleApproveWithdrawal = async (id: string, approve: boolean) => {
    await supabase
      .from('mlm_withdrawals')
      .update({
        status: approve ? 'approved' : 'rejected',
        processed_at: new Date().toISOString(),
      })
      .eq('id', id);

    if (!approve) {
      // Refund
      const wd = withdrawals.find(w => w.id === id);
      if (wd) {
        const { data: u } = await supabase.from('mlm_users').select('current_balance').eq('id', wd.user_id).single();
        if (u) {
          await supabase.from('mlm_users').update({ current_balance: u.current_balance + wd.amount }).eq('id', wd.user_id);
        }
      }
    }

    toast.success(approve ? 'উইথড্রো অনুমোদিত' : 'উইথড্রো প্রত্যাখ্যাত');
    fetchAll();
  };

  const filteredUsers = users.filter(u =>
    u.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    u.email?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    u.phone?.includes(searchQuery)
  );

  const clubLabels: Record<string, string> = {
    daily_club: 'ডেইলি ক্ল্যাব',
    weekly_club: 'উইকলি ক্ল্যাব',
    insurance_club: 'ইনসুরেন্স ক্ল্যাব',
    pension_club: 'পেনশন ক্ল্যাব',
    shareholder_club: 'শেয়ারহোল্ডার ক্ল্যাব',
  };

  if (!user || user.role !== 'admin') return null;

  const tabs = [
    { id: 'overview', label: 'ওভারভিউ' },
    { id: 'users', label: 'ইউজার' },
    { id: 'clubs', label: 'ক্ল্যাব বন্টন' },
    { id: 'withdrawals', label: 'উইথড্রো' },
    { id: 'transactions', label: 'লেনদেন' },
    { id: 'orders', label: 'অর্ডার' },
    { id: 'reports', label: 'রিপোর্ট' },
  ];

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      <div className="max-w-7xl mx-auto px-4 py-8">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between mb-8 gap-4">

          <div>
            <h1 className="text-2xl font-bold text-gray-900">এডমিন ড্যাশবোর্ড</h1>
            <p className="text-gray-500 text-sm">সকল কার্যক্রম পরিচালনা করুন</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={fetchAll} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm hover:bg-indigo-700">
              <RefreshCw size={16} /> রিফ্রেশ
            </button>
            <button
              onClick={handleRunDailyCron}
              disabled={cronRunning}
              className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-orange-500 to-red-500 text-white rounded-xl text-sm hover:from-orange-600 hover:to-red-600 disabled:opacity-50 shadow-lg shadow-orange-500/20 transition-all"
            >
              {cronRunning ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />}
              {cronRunning ? 'চলছে...' : 'দৈনিক কাজ চালান'}
            </button>
          </div>
        </div>

        {/* Cron Result */}
        {cronResult && (
          <div className={`mb-6 p-4 rounded-xl border ${cronResult.success ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`}>
            <h3 className={`font-bold text-sm mb-2 ${cronResult.success ? 'text-green-800' : 'text-red-800'}`}>
              {cronResult.success ? 'দৈনিক কাজ সম্পন্ন' : 'দৈনিক কাজে সমস্যা'}
            </h3>
            {cronResult.results && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div className="bg-white/60 rounded-lg p-2">
                  <p className="text-gray-500">গোল্ড রেফার বন্টন</p>
                  <p className="font-bold text-green-700">{cronResult.results.goldReferralDistributed} জন</p>
                </div>
                <div className="bg-white/60 rounded-lg p-2">
                  <p className="text-gray-500">বকেয়া জমা</p>
                  <p className="font-bold text-orange-700">{cronResult.results.bakeyaAccumulated} জন</p>
                </div>
                <div className="bg-white/60 rounded-lg p-2">
                  <p className="text-gray-500">নিষ্ক্রিয় আইডি</p>
                  <p className="font-bold text-red-700">{cronResult.results.deactivatedUsers} জন</p>
                </div>
                <div className="bg-white/60 rounded-lg p-2">
                  <p className="text-gray-500">মাসিক PV রিসেট</p>
                  <p className="font-bold text-blue-700">{cronResult.results.monthlyPvReset === -1 ? 'স্কিপ' : cronResult.results.monthlyPvReset + ' জন'}</p>
                </div>
                {cronResult.results.errors?.length > 0 && (
                  <div className="col-span-full bg-red-100 rounded-lg p-2">
                    <p className="text-red-700 font-medium">ত্রুটি: {cronResult.results.errors.join(', ')}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}


        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'মোট ইউজার', value: stats.totalUsers, icon: <Users size={22} />, color: 'from-blue-500 to-cyan-500' },
            { label: 'সক্রিয় ইউজার', value: stats.activeUsers, icon: <CheckCircle size={22} />, color: 'from-green-500 to-emerald-500' },
            { label: 'মোট ইনকাম বন্টিত', value: `৳${stats.totalIncome.toLocaleString()}`, icon: <TrendingUp size={22} />, color: 'from-purple-500 to-pink-500' },
            { label: 'মোট উইথড্রো', value: `৳${stats.totalWithdrawals.toLocaleString()}`, icon: <DollarSign size={22} />, color: 'from-orange-500 to-red-500' },
          ].map((s, i) => (
            <div key={i} className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100">
              <div className={`w-11 h-11 bg-gradient-to-br ${s.color} rounded-xl flex items-center justify-center text-white mb-3`}>
                {s.icon}
              </div>
              <p className="text-xs text-gray-500 mb-1">{s.label}</p>
              <p className="text-xl font-bold text-gray-900">{s.value}</p>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-2 mb-6 bg-white rounded-xl p-1.5 shadow-sm border border-gray-100 overflow-x-auto">
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap ${
                activeTab === tab.id ? 'bg-indigo-600 text-white shadow-md' : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
          {/* Overview */}
          {activeTab === 'overview' && (
            <div>
              <h2 className="text-lg font-bold mb-4">সিস্টেম ওভারভিউ</h2>
              <div className="grid md:grid-cols-2 gap-6">
                <div>
                  <h3 className="font-semibold text-sm text-gray-700 mb-3">প্যাকেজ অনুযায়ী ইউজার</h3>
                  {['customer', 'shareholder', 'gold'].map(pkg => {
                    const count = users.filter(u => u.package_type === pkg).length;
                    return (
                      <div key={pkg} className="flex justify-between py-2 border-b border-gray-50">
                        <span className="text-sm text-gray-600 capitalize">{pkg === 'customer' ? 'কাস্টমার' : pkg === 'shareholder' ? 'শেয়ারহোল্ডার' : 'গোল্ড'}</span>
                        <span className="font-bold text-sm">{count}</span>
                      </div>
                    );
                  })}
                </div>
                <div>
                  <h3 className="font-semibold text-sm text-gray-700 mb-3">ক্ল্যাব সদস্য সংখ্যা</h3>
                  {Object.entries(clubLabels).map(([key, label]) => {
                    const count = key === 'daily_club'
                      ? users.filter(u => u.is_active).length
                      : users.filter(u => (u as any)[`is_${key.replace('_club', '')}_club`] || (u as any)[`is_${key}`]).length;
                    return (
                      <div key={key} className="flex justify-between py-2 border-b border-gray-50">
                        <span className="text-sm text-gray-600">{label}</span>
                        <span className="font-bold text-sm">{count}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Users */}
          {activeTab === 'users' && (
            <div>
              <div className="flex items-center gap-4 mb-4">
                <h2 className="text-lg font-bold">ইউজার ম্যানেজমেন্ট</h2>
                <div className="flex-1 max-w-sm relative">
                  <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="নাম, ইমেইল বা ফোন দিয়ে খুঁজুন..."
                    className="w-full pl-9 pr-4 py-2 rounded-lg border border-gray-200 text-sm focus:border-indigo-500 outline-none"
                  />
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50">
                      <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">নাম</th>
                      <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">ইমেইল</th>
                      <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">ফোন</th>
                      <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">প্যাকেজ</th>
                      <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">ব্যালেন্স</th>
                      <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">স্ট্যাটাস</th>
                      <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">অ্যাকশন</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map(u => (
                      <tr key={u.id} className="border-b border-gray-50 hover:bg-gray-50">
                        <td className="py-2 px-3 font-medium">{u.name}</td>
                        <td className="py-2 px-3 text-gray-500 text-xs">{u.email}</td>
                        <td className="py-2 px-3 text-gray-500 text-xs">{u.phone}</td>
                        <td className="py-2 px-3">
                          <span className={`text-xs px-2 py-0.5 rounded-full ${
                            u.package_type === 'gold' ? 'bg-yellow-100 text-yellow-700' :
                            u.package_type === 'shareholder' ? 'bg-purple-100 text-purple-700' :
                            'bg-blue-100 text-blue-700'
                          }`}>{u.package_type}</span>
                        </td>
                        <td className="py-2 px-3 font-medium">৳{(u.current_balance || 0).toLocaleString()}</td>
                        <td className="py-2 px-3">
                          <span className={`text-xs ${u.is_locked ? 'text-red-600' : u.is_active ? 'text-green-600' : 'text-yellow-600'}`}>
                            {u.is_locked ? 'লক' : u.is_active ? 'সক্রিয়' : 'নিষ্ক্রিয়'}
                          </span>
                        </td>
                        <td className="py-2 px-3">
                          <div className="flex gap-1">
                            <button onClick={() => setEditUser({ ...u })} className="p-1.5 rounded-lg hover:bg-indigo-50 text-indigo-600" title="এডিট">
                              <Edit size={14} />
                            </button>
                            <button
                              onClick={() => handleLockUser(u.id, !u.is_locked)}
                              className={`p-1.5 rounded-lg ${u.is_locked ? 'hover:bg-green-50 text-green-600' : 'hover:bg-red-50 text-red-600'}`}
                              title={u.is_locked ? 'আনলক' : 'লক'}
                            >
                              {u.is_locked ? <Unlock size={14} /> : <Lock size={14} />}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Clubs */}
          {activeTab === 'clubs' && (
            <div>
              <h2 className="text-lg font-bold mb-4">ক্ল্যাব বোনাস বন্টন</h2>
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                {clubPools.map(pool => {
                  const memberCount = pool.club_type === 'daily_club'
                    ? users.filter(u => u.is_active).length
                    : users.filter(u => {
                        if (pool.club_type === 'weekly_club') return u.is_weekly_club;
                        if (pool.club_type === 'insurance_club') return u.is_insurance_club;
                        if (pool.club_type === 'pension_club') return u.is_pension_club;
                        if (pool.club_type === 'shareholder_club') return u.is_shareholder_club;
                        return false;
                      }).length;

                  return (
                    <div key={pool.id} className="bg-gradient-to-br from-gray-50 to-white rounded-xl p-5 border border-gray-200">
                      <h3 className="font-bold text-gray-800 mb-2">{clubLabels[pool.club_type] || pool.club_type}</h3>
                      <p className="text-2xl font-bold text-indigo-600 mb-1">৳{(pool.total_amount || 0).toLocaleString()}</p>
                      <p className="text-xs text-gray-500 mb-3">সদস্য: {memberCount} জন</p>
                      {memberCount > 0 && pool.total_amount > 0 && (
                        <p className="text-xs text-gray-400 mb-3">প্রতি জনে: ৳{Math.floor(pool.total_amount / memberCount)}</p>
                      )}
                      <button
                        onClick={() => handleDistributeClub(pool.club_type)}
                        disabled={loading || pool.total_amount <= 0}
                        className="w-full py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 disabled:opacity-50 transition-colors"
                      >
                        বন্টন করুন
                      </button>
                      {pool.last_distributed_at && (
                        <p className="text-[10px] text-gray-400 mt-2">
                          সর্বশেষ: {new Date(pool.last_distributed_at).toLocaleDateString('bn-BD')}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Withdrawals */}
          {activeTab === 'withdrawals' && (
            <div>
              <h2 className="text-lg font-bold mb-4">উইথড্রো অনুরোধ</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50">
                      <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">ইউজার</th>
                      <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">পরিমাণ</th>
                      <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">চার্জ</th>
                      <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">নেট</th>
                      <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">মাধ্যম</th>
                      <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">একাউন্ট</th>
                      <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">স্ট্যাটাস</th>
                      <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">অ্যাকশন</th>
                    </tr>
                  </thead>
                  <tbody>
                    {withdrawals.map(wd => (
                      <tr key={wd.id} className="border-b border-gray-50">
                        <td className="py-2 px-3">{wd.user?.name || 'N/A'}</td>
                        <td className="py-2 px-3 font-medium">৳{wd.amount}</td>
                        <td className="py-2 px-3 text-red-500">৳{wd.charge}</td>
                        <td className="py-2 px-3 font-bold text-green-600">৳{wd.net_amount}</td>
                        <td className="py-2 px-3">{wd.method}</td>
                        <td className="py-2 px-3 text-xs">{wd.account_number}</td>
                        <td className="py-2 px-3">
                          <span className={`text-xs px-2 py-0.5 rounded-full ${
                            wd.status === 'approved' ? 'bg-green-100 text-green-700' :
                            wd.status === 'rejected' ? 'bg-red-100 text-red-700' :
                            'bg-yellow-100 text-yellow-700'
                          }`}>{wd.status}</span>
                        </td>
                        <td className="py-2 px-3">
                          {wd.status === 'pending' && (
                            <div className="flex gap-1">
                              <button onClick={() => handleApproveWithdrawal(wd.id, true)} className="p-1 rounded bg-green-100 text-green-600 hover:bg-green-200">
                                <CheckCircle size={14} />
                              </button>
                              <button onClick={() => handleApproveWithdrawal(wd.id, false)} className="p-1 rounded bg-red-100 text-red-600 hover:bg-red-200">
                                <XCircle size={14} />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Transactions */}
          {activeTab === 'transactions' && (
            <div>
              <h2 className="text-lg font-bold mb-4">সকল লেনদেন</h2>
              <div className="space-y-2">
                {transactions.map(txn => (
                  <div key={txn.id} className="flex items-center justify-between py-3 px-4 rounded-xl bg-gray-50">
                    <div>
                      <p className="text-sm font-medium text-gray-700">{txn.user?.name} - {txn.description}</p>
                      <p className="text-xs text-gray-400">{txn.type} • {new Date(txn.created_at).toLocaleDateString('bn-BD')}</p>
                    </div>
                    <span className={`font-bold text-sm ${txn.amount >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                      {txn.amount >= 0 ? '+' : ''}৳{Math.abs(txn.amount).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Orders */}
          {activeTab === 'orders' && (
            <div>
              <h2 className="text-lg font-bold mb-4">অর্ডার সমূহ</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50">
                      <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">অর্ডার ID</th>
                      <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">কাস্টমার</th>
                      <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">মোট</th>
                      <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">স্ট্যাটাস</th>
                      <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">তারিখ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map(order => (
                      <tr key={order.id} className="border-b border-gray-50">
                        <td className="py-2 px-3 font-mono text-xs">{order.id.slice(0, 8)}...</td>
                        <td className="py-2 px-3">{order.customer?.name || order.shipping_address?.name || 'N/A'}</td>
                        <td className="py-2 px-3 font-bold">৳{((order.total || 0) / 100).toLocaleString()}</td>
                        <td className="py-2 px-3">
                          <span className={`text-xs px-2 py-0.5 rounded-full ${
                            order.status === 'paid' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'
                          }`}>{order.status}</span>
                        </td>
                        <td className="py-2 px-3 text-xs">{new Date(order.created_at).toLocaleDateString('bn-BD')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Reports */}
          {activeTab === 'reports' && (
            <div>
              <h2 className="text-lg font-bold mb-4">রিপোর্ট</h2>
              <div className="grid md:grid-cols-2 gap-6">
                <div className="bg-gray-50 rounded-xl p-5">
                  <h3 className="font-semibold mb-3">প্যাকেজ বিক্রয় রিপোর্ট</h3>
                  {['customer', 'shareholder', 'gold'].map(pkg => {
                    const pkgUsers = users.filter(u => u.package_type === pkg);
                    const totalPV = pkgUsers.reduce((s, u) => s + (u.pv_points || 0), 0);
                    return (
                      <div key={pkg} className="flex justify-between py-2 border-b border-gray-200 text-sm">
                        <span>{pkg === 'customer' ? 'কাস্টমার' : pkg === 'shareholder' ? 'শেয়ারহোল্ডার' : 'গোল্ড'}</span>
                        <span className="font-bold">{pkgUsers.length} জন (PV: {totalPV})</span>
                      </div>
                    );
                  })}
                </div>
                <div className="bg-gray-50 rounded-xl p-5">
                  <h3 className="font-semibold mb-3">আর্থিক সারসংক্ষেপ</h3>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between py-2 border-b border-gray-200">
                      <span>মোট ব্যালেন্স (সকল ইউজার)</span>
                      <span className="font-bold">৳{users.reduce((s, u) => s + (u.current_balance || 0), 0).toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between py-2 border-b border-gray-200">
                      <span>মোট ইনকাম বন্টিত</span>
                      <span className="font-bold">৳{stats.totalIncome.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between py-2 border-b border-gray-200">
                      <span>মোট উইথড্রো</span>
                      <span className="font-bold">৳{stats.totalWithdrawals.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between py-2 border-b border-gray-200">
                      <span>ক্ল্যাব পুল মোট</span>
                      <span className="font-bold">৳{clubPools.reduce((s, p) => s + (p.total_amount || 0), 0).toLocaleString()}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Edit User Modal */}
        {editUser && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-2xl p-6 max-w-md w-full max-h-[90vh] overflow-y-auto">
              <h2 className="text-lg font-bold mb-4">ইউজার এডিট</h2>
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-medium text-gray-500">নাম</label>
                  <input value={editUser.name} onChange={e => setEditUser({ ...editUser, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm" />
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-500">ইমেইল</label>
                  <input value={editUser.email} onChange={e => setEditUser({ ...editUser, email: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm" />
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-500">ফোন</label>
                  <input value={editUser.phone || ''} onChange={e => setEditUser({ ...editUser, phone: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm" />
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-500">পাসওয়ার্ড</label>
                  <input value={editUser.password_hash} onChange={e => setEditUser({ ...editUser, password_hash: e.target.value })} className="w-full px-3 py-2 rounded-lg border text-sm" />
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-500">ব্যালেন্স</label>
                  <input type="number" value={editUser.current_balance} onChange={e => setEditUser({ ...editUser, current_balance: parseInt(e.target.value) || 0 })} className="w-full px-3 py-2 rounded-lg border text-sm" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { key: 'is_active', label: 'সক্রিয়' },
                    { key: 'is_locked', label: 'লক' },
                    { key: 'is_weekly_club', label: 'উইকলি ক্ল্যাব' },
                    { key: 'is_insurance_club', label: 'ইনসুরেন্স ক্ল্যাব' },
                    { key: 'is_pension_club', label: 'পেনশন ক্ল্যাব' },
                    { key: 'is_shareholder_club', label: 'শেয়ারহোল্ডার ক্ল্যাব' },
                    { key: 'is_daily_club', label: 'ডেইলি ক্ল্যাব' },
                  ].map(f => (
                    <label key={f.key} className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={editUser[f.key] || false}
                        onChange={e => setEditUser({ ...editUser, [f.key]: e.target.checked })}
                        className="rounded"
                      />
                      {f.label}
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex gap-3 mt-6">
                <button onClick={() => setEditUser(null)} className="flex-1 py-2 border border-gray-200 rounded-lg text-sm font-medium hover:bg-gray-50">
                  বাতিল
                </button>
                <button onClick={handleUpdateUser} disabled={loading} className="flex-1 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50">
                  {loading ? 'সেভ হচ্ছে...' : 'সেভ করুন'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      <Footer />
    </div>
  );
}
