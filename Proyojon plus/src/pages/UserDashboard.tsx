import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import {
  Wallet, TrendingUp, Users, Gift, Shield, Crown, Award, Clock,
  ArrowUpRight, ArrowDownRight, Copy, RefreshCw, Send, CreditCard,
  Package, Timer, ChevronDown, ChevronUp
} from 'lucide-react';
import { toast } from 'sonner';

export default function UserDashboard() {
  const { user, refreshUser, logout } = useAuth();
  const navigate = useNavigate();
  const [transactions, setTransactions] = useState<any[]>([]);
  const [referrals, setReferrals] = useState<any[]>([]);
  const [generations, setGenerations] = useState<any[][]>([[], [], [], [], []]);
  const [activeTab, setActiveTab] = useState('overview');
  const [withdrawForm, setWithdrawForm] = useState({ amount: '', method: 'bkash', account: '' });
  const [transferForm, setTransferForm] = useState({ amount: '', toEmail: '' });
  const [goldCountdown, setGoldCountdown] = useState({ days: 0, hours: 0, minutes: 0, seconds: 0 });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!user) {
      navigate('/login');
      return;
    }
    if (user.role === 'admin') {
      navigate('/admin');
      return;
    }
    fetchData();
  }, [user]);

  // Gold package countdown
  useEffect(() => {
    if (user?.package_type === 'gold' && user.gold_package_start) {
      const interval = setInterval(() => {
        const start = new Date(user.gold_package_start!).getTime();
        const end = start + 365 * 24 * 60 * 60 * 1000;
        const now = Date.now();
        const remaining = Math.max(0, end - now);

        setGoldCountdown({
          days: Math.floor(remaining / (1000 * 60 * 60 * 24)),
          hours: Math.floor((remaining % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60)),
          minutes: Math.floor((remaining % (1000 * 60 * 60)) / (1000 * 60)),
          seconds: Math.floor((remaining % (1000 * 60)) / 1000),
        });
      }, 1000);
      return () => clearInterval(interval);
    }
  }, [user]);

  const fetchData = async () => {
    if (!user) return;

    // Fetch transactions
    const { data: txns } = await supabase
      .from('mlm_transactions')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(50);
    if (txns) setTransactions(txns);

    // Fetch direct referrals
    const { data: refs } = await supabase
      .from('mlm_users')
      .select('id, name, email, phone, package_type, is_active, created_at, pv_points')
      .eq('referrer_id', user.id)
      .order('created_at', { ascending: false });
    if (refs) setReferrals(refs);

    // Fetch 5 generations
    await fetchGenerations(user.id);
  };

  const fetchGenerations = async (userId: string) => {
    const gens: any[][] = [[], [], [], [], []];

    // Gen 1: Direct referrals
    const { data: gen1 } = await supabase
      .from('mlm_users')
      .select('id, name, email, package_type, is_active, pv_points, created_at')
      .eq('referrer_id', userId);
    gens[0] = gen1 || [];

    // Gen 2-5
    for (let i = 1; i < 5; i++) {
      const parentIds = gens[i - 1].map(u => u.id);
      if (parentIds.length === 0) break;
      const { data } = await supabase
        .from('mlm_users')
        .select('id, name, email, package_type, is_active, pv_points, created_at')
        .in('referrer_id', parentIds);
      gens[i] = data || [];
    }

    setGenerations(gens);
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setLoading(true);

    const amount = parseInt(withdrawForm.amount);
    if (isNaN(amount) || amount <= 0) {
      toast.error('সঠিক পরিমাণ লিখুন');
      setLoading(false);
      return;
    }
    if (amount > user.current_balance) {
      toast.error('পর্যাপ্ত ব্যালেন্স নেই');
      setLoading(false);
      return;
    }

    const charge = Math.floor(amount * 0.05);
    const netAmount = amount - charge;

    const { error } = await supabase.from('mlm_withdrawals').insert({
      user_id: user.id,
      amount,
      charge,
      net_amount: netAmount,
      method: withdrawForm.method,
      account_number: withdrawForm.account,
    });

    if (!error) {
      await supabase
        .from('mlm_users')
        .update({ current_balance: user.current_balance - amount })
        .eq('id', user.id);

      await supabase.from('mlm_transactions').insert({
        user_id: user.id,
        type: 'withdrawal',
        amount: -amount,
        description: `উইথড্রো - ${withdrawForm.method} (${withdrawForm.account}) - চার্জ: ৳${charge}`,
      });

      toast.success(`উইথড্রো সফল! নেট পরিমাণ: ৳${netAmount}`);
      setWithdrawForm({ amount: '', method: 'bkash', account: '' });
      await refreshUser();
      fetchData();
    } else {
      toast.error('উইথড্রো করতে সমস্যা হয়েছে');
    }
    setLoading(false);
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setLoading(true);

    const amount = parseInt(transferForm.amount);
    if (isNaN(amount) || amount <= 0) {
      toast.error('সঠিক পরিমাণ লিখুন');
      setLoading(false);
      return;
    }
    if (amount > user.current_balance) {
      toast.error('পর্যাপ্ত ব্যালেন্স নেই');
      setLoading(false);
      return;
    }

    const { data: toUser } = await supabase
      .from('mlm_users')
      .select('id, name')
      .eq('email', transferForm.toEmail)
      .single();

    if (!toUser) {
      toast.error('প্রাপকের ইমেইল পাওয়া যায়নি');
      setLoading(false);
      return;
    }

    // Deduct from sender
    await supabase
      .from('mlm_users')
      .update({ current_balance: user.current_balance - amount })
      .eq('id', user.id);

    // Add to receiver
    const { data: receiver } = await supabase
      .from('mlm_users')
      .select('current_balance')
      .eq('id', toUser.id)
      .single();

    await supabase
      .from('mlm_users')
      .update({ current_balance: (receiver?.current_balance || 0) + amount })
      .eq('id', toUser.id);

    // Record transfer
    await supabase.from('mlm_transfers').insert({
      from_user_id: user.id,
      to_user_id: toUser.id,
      amount,
    });

    await supabase.from('mlm_transactions').insert([
      { user_id: user.id, type: 'transfer_out', amount: -amount, description: `ট্রান্সফার - ${toUser.name}`, related_user_id: toUser.id },
      { user_id: toUser.id, type: 'transfer_in', amount, description: `ট্রান্সফার প্রাপ্ত - ${user.name}`, related_user_id: user.id },
    ]);

    toast.success(`৳${amount} সফলভাবে ${toUser.name} কে ট্রান্সফার করা হয়েছে`);
    setTransferForm({ amount: '', toEmail: '' });
    await refreshUser();
    fetchData();
    setLoading(false);
  };

  const copyReferralLink = () => {
    if (!user) return;
    const link = `${window.location.origin}/register?ref=${user.id}`;
    navigator.clipboard.writeText(link);
    toast.success('রেফারাল লিংক কপি করা হয়েছে!');
  };

  const isExpired = user ? new Date(user.expires_at) < new Date() : false;
  const daysLeft = user ? Math.max(0, Math.ceil((new Date(user.expires_at).getTime() - Date.now()) / (1000 * 60 * 60 * 24))) : 0;

  if (!user) return null;

  const tabs = [
    { id: 'overview', label: 'ওভারভিউ' },
    { id: 'generations', label: 'জেনারেশন' },
    { id: 'transactions', label: 'লেনদেন' },
    { id: 'withdraw', label: 'উইথড্রো' },
    { id: 'transfer', label: 'ট্রান্সফার' },
  ];

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />

      {/* Gold Package Countdown */}
      {user.package_type === 'gold' && user.gold_package_start && (
        <div className="bg-gradient-to-r from-yellow-500 to-orange-500 text-white">
          <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-center gap-6">
            <Timer size={20} />
            <span className="font-semibold text-sm">গোল্ড প্যাকেজ কাউন্টডাউন:</span>
            <div className="flex items-center gap-2">
              {[
                { value: goldCountdown.days, label: 'দিন' },
                { value: goldCountdown.hours, label: 'ঘন্টা' },
                { value: goldCountdown.minutes, label: 'মিনিট' },
                { value: goldCountdown.seconds, label: 'সেকেন্ড' },
              ].map((t, i) => (
                <React.Fragment key={i}>
                  <div className="bg-white/20 backdrop-blur-sm rounded-lg px-3 py-1 text-center min-w-[50px]">
                    <p className="text-lg font-bold">{String(t.value).padStart(2, '0')}</p>
                    <p className="text-[10px]">{t.label}</p>
                  </div>
                  {i < 3 && <span className="text-xl font-bold">:</span>}
                </React.Fragment>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Expiry Warning */}
      {isExpired && (
        <div className="bg-red-500 text-white text-center py-3 text-sm font-medium">
          আপনার আইডির মেয়াদ শেষ হয়ে গেছে! ১০০ পয়েন্টের পণ্য ক্রয় করে রিএকটিভ করুন।
          <Link to="/shop" className="underline ml-2 font-bold">শপে যান</Link>
        </div>
      )}
      {!isExpired && daysLeft <= 7 && (
        <div className="bg-yellow-500 text-white text-center py-2 text-sm">
          আপনার আইডির মেয়াদ {daysLeft} দিন বাকি আছে
        </div>
      )}

      <div className="max-w-7xl mx-auto px-4 py-8">
        {/* Welcome */}
        <div className="flex flex-col md:flex-row md:items-center justify-between mb-8 gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">স্বাগতম, {user.name}!</h1>
            <p className="text-gray-500 text-sm">
              {user.package_type === 'customer' ? 'কাস্টমার' : user.package_type === 'shareholder' ? 'শেয়ারহোল্ডার' : 'গোল্ড'} প্যাকেজ
              {user.is_active ? ' • সক্রিয়' : ' • নিষ্ক্রিয়'}
            </p>
          </div>
          <div className="flex gap-3">
            <button onClick={copyReferralLink} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-medium hover:bg-indigo-700 transition-colors">
              <Copy size={16} /> রেফার লিংক কপি
            </button>
            <Link to="/shop" className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-xl text-sm font-medium hover:bg-green-700 transition-colors">
              <Package size={16} /> শপ
            </Link>
          </div>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'কারেন্ট ব্যালেন্স', value: `৳${(user.current_balance || 0).toLocaleString()}`, icon: <Wallet size={22} />, color: 'from-blue-500 to-cyan-500' },
            { label: 'টোটাল ইনকাম', value: `৳${(user.total_income || 0).toLocaleString()}`, icon: <TrendingUp size={22} />, color: 'from-green-500 to-emerald-500' },
            { label: 'ডিরেক্ট রেফারাল', value: user.direct_referrals_count || 0, icon: <Users size={22} />, color: 'from-purple-500 to-pink-500' },
            { label: 'গোল্ড রেফার ইনকাম', value: `৳${(user.gold_referral_income || 0).toLocaleString()}`, icon: <Award size={22} />, color: 'from-yellow-500 to-orange-500' },
          ].map((stat, i) => (
            <div key={i} className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100">
              <div className={`w-11 h-11 bg-gradient-to-br ${stat.color} rounded-xl flex items-center justify-center text-white mb-3`}>
                {stat.icon}
              </div>
              <p className="text-xs text-gray-500 mb-1">{stat.label}</p>
              <p className="text-xl font-bold text-gray-900">{stat.value}</p>
            </div>
          ))}
        </div>

        {/* Club Status */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-8">
          {[
            { label: 'ডেইলি ক্ল্যাব', active: user.is_daily_club, icon: <Gift size={18} /> },
            { label: 'উইকলি ক্ল্যাব', active: user.is_weekly_club, icon: <Clock size={18} /> },
            { label: 'ইনসুরেন্স ক্ল্যাব', active: user.is_insurance_club, icon: <Shield size={18} /> },
            { label: 'পেনশন ক্ল্যাব', active: user.is_pension_club, icon: <Crown size={18} /> },
            { label: 'শেয়ারহোল্ডার ক্ল্যাব', active: user.is_shareholder_club, icon: <Award size={18} /> },
          ].map((club, i) => (
            <div key={i} className={`rounded-xl p-4 border ${club.active ? 'bg-green-50 border-green-200' : 'bg-gray-50 border-gray-200'}`}>
              <div className="flex items-center gap-2 mb-1">
                <span className={club.active ? 'text-green-600' : 'text-gray-400'}>{club.icon}</span>
                <span className="text-xs font-medium text-gray-700">{club.label}</span>
              </div>
              <span className={`text-xs font-bold ${club.active ? 'text-green-600' : 'text-gray-400'}`}>
                {club.active ? 'সদস্য' : 'অযোগ্য'}
              </span>
            </div>
          ))}
        </div>

        {/* Bakeya for Gold */}
        {user.package_type === 'gold' && (
          <div className="bg-orange-50 border border-orange-200 rounded-2xl p-5 mb-8">
            <div className="flex items-center gap-3">
              <Award size={24} className="text-orange-600" />
              <div>
                <p className="font-semibold text-orange-800">বকেয়া হিসাব</p>
                <p className="text-2xl font-bold text-orange-600">৳{(user.bakeya_amount || 0).toLocaleString()}</p>
                <p className="text-xs text-orange-500 mt-1">প্যাকেজ বাতিল করতে এই পরিমাণ পরিশোধ করতে হবে</p>
              </div>
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="flex flex-wrap gap-2 mb-6 bg-white rounded-xl p-1.5 shadow-sm border border-gray-100">
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeTab === tab.id
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
          {activeTab === 'overview' && (
            <div>
              <h2 className="text-lg font-bold text-gray-900 mb-4">একাউন্ট তথ্য</h2>
              <div className="grid md:grid-cols-2 gap-6">
                <div className="space-y-3">
                  <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-sm text-gray-500">আইডি</span>
                    <span className="text-sm font-mono text-gray-700">{user.id.slice(0, 8)}...</span>
                  </div>
                  <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-sm text-gray-500">ইমেইল</span>
                    <span className="text-sm text-gray-700">{user.email}</span>
                  </div>
                  <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-sm text-gray-500">ফোন</span>
                    <span className="text-sm text-gray-700">{user.phone}</span>
                  </div>
                  <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-sm text-gray-500">প্যাকেজ</span>
                    <span className="text-sm font-semibold text-indigo-600">
                      {user.package_type === 'customer' ? 'কাস্টমার' : user.package_type === 'shareholder' ? 'শেয়ারহোল্ডার' : 'গোল্ড'}
                    </span>
                  </div>
                  <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-sm text-gray-500">মেয়াদ</span>
                    <span className={`text-sm font-semibold ${isExpired ? 'text-red-600' : 'text-green-600'}`}>
                      {isExpired ? 'মেয়াদ শেষ' : `${daysLeft} দিন বাকি`}
                    </span>
                  </div>
                </div>
                <div className="space-y-3">
                  <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-sm text-gray-500">PV পয়েন্ট</span>
                    <span className="text-sm font-bold text-gray-700">{user.pv_points}</span>
                  </div>
                  <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-sm text-gray-500">PS পয়েন্ট</span>
                    <span className="text-sm font-bold text-gray-700">{user.ps_points}</span>
                  </div>
                  <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-sm text-gray-500">GP পয়েন্ট</span>
                    <span className="text-sm font-bold text-gray-700">{user.gp_points}</span>
                  </div>
                  <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-sm text-gray-500">মাসিক PV ক্রয়</span>
                    <span className="text-sm font-bold text-gray-700">{user.monthly_pv_purchased}</span>
                  </div>
                  <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-sm text-gray-500">গোল্ড রেফার পেন্ডিং</span>
                    <span className="text-sm font-bold text-orange-600">৳{(user.gold_referral_pending || 0).toLocaleString()}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'generations' && (
            <div>
              <h2 className="text-lg font-bold text-gray-900 mb-4">জেনারেশন টেবিল (PV বোনাস ১%)</h2>
              {generations.map((gen, i) => (
                <div key={i} className="mb-6">
                  <h3 className="text-sm font-bold text-indigo-600 mb-2">
                    জেনারেশন {i + 1} ({gen.length} জন)
                  </h3>
                  {gen.length === 0 ? (
                    <p className="text-xs text-gray-400 py-2">কোন সদস্য নেই</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="bg-gray-50">
                            <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">নাম</th>
                            <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">ইমেইল</th>
                            <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">প্যাকেজ</th>
                            <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">PV</th>
                            <th className="text-left py-2 px-3 text-xs font-medium text-gray-500">স্ট্যাটাস</th>
                          </tr>
                        </thead>
                        <tbody>
                          {gen.map((member: any) => (
                            <tr key={member.id} className="border-b border-gray-50">
                              <td className="py-2 px-3 text-gray-700">{member.name}</td>
                              <td className="py-2 px-3 text-gray-500 text-xs">{member.email}</td>
                              <td className="py-2 px-3">
                                <span className={`text-xs px-2 py-0.5 rounded-full ${
                                  member.package_type === 'gold' ? 'bg-yellow-100 text-yellow-700' :
                                  member.package_type === 'shareholder' ? 'bg-purple-100 text-purple-700' :
                                  'bg-blue-100 text-blue-700'
                                }`}>
                                  {member.package_type}
                                </span>
                              </td>
                              <td className="py-2 px-3 font-medium">{member.pv_points}</td>
                              <td className="py-2 px-3">
                                <span className={`text-xs ${member.is_active ? 'text-green-600' : 'text-red-500'}`}>
                                  {member.is_active ? 'সক্রিয়' : 'নিষ্ক্রিয়'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {activeTab === 'transactions' && (
            <div>
              <h2 className="text-lg font-bold text-gray-900 mb-4">লেনদেনের ইতিহাস</h2>
              {transactions.length === 0 ? (
                <p className="text-gray-400 text-center py-8">কোন লেনদেন নেই</p>
              ) : (
                <div className="space-y-2">
                  {transactions.map(txn => (
                    <div key={txn.id} className="flex items-center justify-between py-3 px-4 rounded-xl bg-gray-50 hover:bg-gray-100 transition-colors">
                      <div className="flex items-center gap-3">
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center ${txn.amount >= 0 ? 'bg-green-100 text-green-600' : 'bg-red-100 text-red-600'}`}>
                          {txn.amount >= 0 ? <ArrowDownRight size={16} /> : <ArrowUpRight size={16} />}
                        </div>
                        <div>
                          <p className="text-sm font-medium text-gray-700">{txn.description}</p>
                          <p className="text-xs text-gray-400">{new Date(txn.created_at).toLocaleDateString('bn-BD')}</p>
                        </div>
                      </div>
                      <span className={`font-bold text-sm ${txn.amount >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                        {txn.amount >= 0 ? '+' : ''}৳{Math.abs(txn.amount).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'withdraw' && (
            <div>
              <h2 className="text-lg font-bold text-gray-900 mb-4">উইথড্রো (চার্জ ৫%)</h2>
              <form onSubmit={handleWithdraw} className="max-w-md space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">পরিমাণ (৳)</label>
                  <input
                    type="number"
                    value={withdrawForm.amount}
                    onChange={e => setWithdrawForm({ ...withdrawForm, amount: e.target.value })}
                    required
                    className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 outline-none text-sm"
                    placeholder="পরিমাণ লিখুন"
                  />
                  {withdrawForm.amount && (
                    <p className="text-xs text-gray-500 mt-1">
                      চার্জ: ৳{Math.floor(parseInt(withdrawForm.amount) * 0.05)} | পাবেন: ৳{parseInt(withdrawForm.amount) - Math.floor(parseInt(withdrawForm.amount) * 0.05)}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">মাধ্যম</label>
                  <div className="grid grid-cols-4 gap-2">
                    {['bkash', 'nagad', 'rocket', 'bank'].map(m => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setWithdrawForm({ ...withdrawForm, method: m })}
                        className={`py-2 rounded-lg text-xs font-medium border transition-all ${
                          withdrawForm.method === m
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300'
                        }`}
                      >
                        {m === 'bkash' ? 'বিকাশ' : m === 'nagad' ? 'নগদ' : m === 'rocket' ? 'রকেট' : 'ব্যাংক'}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">একাউন্ট নম্বর</label>
                  <input
                    type="text"
                    value={withdrawForm.account}
                    onChange={e => setWithdrawForm({ ...withdrawForm, account: e.target.value })}
                    required
                    className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 outline-none text-sm"
                    placeholder="একাউন্ট নম্বর"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-bold rounded-xl hover:from-indigo-700 hover:to-purple-700 disabled:opacity-50 transition-all"
                >
                  {loading ? 'প্রসেসিং...' : 'উইথড্রো করুন'}
                </button>
              </form>
            </div>
          )}

          {activeTab === 'transfer' && (
            <div>
              <h2 className="text-lg font-bold text-gray-900 mb-4">আইডি টু আইডি ট্রান্সফার</h2>
              <form onSubmit={handleTransfer} className="max-w-md space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">প্রাপকের ইমেইল</label>
                  <input
                    type="email"
                    value={transferForm.toEmail}
                    onChange={e => setTransferForm({ ...transferForm, toEmail: e.target.value })}
                    required
                    className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 outline-none text-sm"
                    placeholder="প্রাপকের ইমেইল"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">পরিমাণ (৳)</label>
                  <input
                    type="number"
                    value={transferForm.amount}
                    onChange={e => setTransferForm({ ...transferForm, amount: e.target.value })}
                    required
                    className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 outline-none text-sm"
                    placeholder="পরিমাণ লিখুন"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 bg-gradient-to-r from-green-600 to-emerald-600 text-white font-bold rounded-xl hover:from-green-700 hover:to-emerald-700 disabled:opacity-50 transition-all"
                >
                  {loading ? 'প্রসেসিং...' : 'ট্রান্সফার করুন'}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
      <Footer />
    </div>
  );
}
