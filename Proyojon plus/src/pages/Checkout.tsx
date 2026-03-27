import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, PaymentElement, useStripe, useElements } from '@stripe/react-stripe-js';
import { supabase } from '@/lib/supabase';
import { useCart } from '@/contexts/CartContext';
import { useAuth } from '@/contexts/AuthContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { CreditCard, Truck, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';

const STRIPE_ACCOUNT_ID = 'STRIPE_ACCOUNT_ID';
const stripePromise = STRIPE_ACCOUNT_ID && STRIPE_ACCOUNT_ID !== 'STRIPE_ACCOUNT_ID'
  ? loadStripe('pk_live_51OJhJBHdGQpsHqInIzu7c6PzGPSH0yImD4xfpofvxvFZs0VFhPRXZCyEgYkkhOtBOXFWvssYASs851mflwQvjnrl00T6DbUwWZ', { stripeAccount: STRIPE_ACCOUNT_ID })
  : null;

function PaymentForm({ onSuccess }: { onSuccess: (pi: any) => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stripe || !elements) return;
    setLoading(true);
    setError('');

    const { error: submitError, paymentIntent } = await stripe.confirmPayment({
      elements,
      redirect: 'if_required',
    });

    if (submitError) {
      setError(submitError.message || 'পেমেন্ট করতে সমস্যা হয়েছে');
      setLoading(false);
    } else if (paymentIntent?.status === 'succeeded') {
      onSuccess(paymentIntent);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <PaymentElement />
      {error && <p className="text-red-500 text-sm mt-2">{error}</p>}
      <button
        type="submit"
        disabled={!stripe || loading}
        className="w-full mt-4 py-3.5 bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-bold rounded-xl hover:from-indigo-700 hover:to-purple-700 disabled:opacity-50 transition-all shadow-lg"
      >
        {loading ? 'প্রসেসিং...' : 'পেমেন্ট করুন'}
      </button>
    </form>
  );
}

export default function Checkout() {
  const navigate = useNavigate();
  const { cart, cartTotal, totalPvPoints, clearCart } = useCart();
  const { user } = useAuth();
  const [clientSecret, setClientSecret] = useState('');
  const [paymentError, setPaymentError] = useState('');
  const [shippingCost] = useState(0); // Free shipping
  const [tax] = useState(0); // No tax
  const [shippingAddress, setShippingAddress] = useState({
    name: user?.name || '',
    email: user?.email || '',
    phone: user?.phone || '',
    address: '',
    city: '',
    state: '',
    zip: '',
    referrer_name: '',
    referrer_phone: '',
  });

  useEffect(() => {
    if (cart.length === 0) {
      navigate('/cart');
      return;
    }

    const total = cartTotal + shippingCost + tax;
    if (total > 0) {
      supabase.functions.invoke('create-payment-intent', {
        body: { amount: total, currency: 'bdt' }
      }).then(({ data, error }) => {
        if (error) {
          console.error('Payment intent error:', error);
          setPaymentError('পেমেন্ট সিস্টেম সেটআপ হচ্ছে। অনুগ্রহ করে পরে চেষ্টা করুন।');
          return;
        }
        if (data?.clientSecret) setClientSecret(data.clientSecret);
        else setPaymentError('পেমেন্ট সিস্টেম সেটআপ হচ্ছে। অনুগ্রহ করে পরে চেষ্টা করুন।');
      });
    }
  }, []);

  const handlePaymentSuccess = async (paymentIntent: any) => {
    try {
      // Create or find customer
      const { data: customer } = await supabase
        .from('ecom_customers')
        .upsert(
          { email: shippingAddress.email, name: shippingAddress.name, phone: shippingAddress.phone },
          { onConflict: 'email' }
        )
        .select('id')
        .single();

      const subtotal = cartTotal;
      const orderTotal = subtotal + shippingCost + tax;

      // Create order
      const { data: order } = await supabase
        .from('ecom_orders')
        .insert({
          customer_id: customer?.id,
          status: 'paid',
          subtotal,
          tax,
          shipping: shippingCost,
          total: orderTotal,
          shipping_address: shippingAddress,
          stripe_payment_intent_id: paymentIntent.id,
          notes: shippingAddress.referrer_name ? `রেফারার: ${shippingAddress.referrer_name} (${shippingAddress.referrer_phone})` : null,
        })
        .select('id')
        .single();

      if (order) {
        const orderItems = cart.map(item => ({
          order_id: order.id,
          product_id: item.product_id,
          variant_id: item.variant_id || null,
          product_name: item.name,
          variant_title: item.variant_title || null,
          sku: item.sku || null,
          quantity: item.quantity,
          unit_price: item.price,
          total: item.price * item.quantity,
        }));
        await supabase.from('ecom_order_items').insert(orderItems);

        // Update user PV if logged in
        if (user) {
          const newPV = (user.monthly_pv_purchased || 0) + totalPvPoints;
          await supabase
            .from('mlm_users')
            .update({
              monthly_pv_purchased: newPV,
              pv_points: (user.pv_points || 0) + totalPvPoints,
            })
            .eq('id', user.id);

          // Check reactivation (100 PV monthly)
          if (newPV >= 100) {
            const newExpiry = new Date();
            newExpiry.setDate(newExpiry.getDate() + 30);
            await supabase
              .from('mlm_users')
              .update({
                is_active: true,
                expires_at: newExpiry.toISOString(),
              })
              .eq('id', user.id);
          }
        }
      }

      clearCart();
      navigate('/order-confirmation?id=' + (order?.id || ''));
    } catch (err) {
      console.error('Order creation error:', err);
      toast.error('অর্ডার তৈরি করতে সমস্যা হয়েছে');
    }
  };

  const total = cartTotal + shippingCost + tax;

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      <div className="max-w-5xl mx-auto px-4 py-8">
        <h1 className="text-2xl font-bold text-gray-900 mb-8">চেকআউট</h1>

        <div className="grid lg:grid-cols-2 gap-8">
          {/* Left - Forms */}
          <div className="space-y-6">
            {/* Shipping */}
            <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100">
              <h2 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
                <Truck size={20} className="text-indigo-600" />
                শিপিং তথ্য
              </h2>
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <label className="text-xs font-medium text-gray-500 mb-1 block">নাম *</label>
                  <input
                    value={shippingAddress.name}
                    onChange={e => setShippingAddress({ ...shippingAddress, name: e.target.value })}
                    required
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:border-indigo-500 outline-none"
                    placeholder="আপনার নাম"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-500 mb-1 block">ইমেইল *</label>
                  <input
                    type="email"
                    value={shippingAddress.email}
                    onChange={e => setShippingAddress({ ...shippingAddress, email: e.target.value })}
                    required
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:border-indigo-500 outline-none"
                    placeholder="your@email.com"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-500 mb-1 block">ফোন *</label>
                  <input
                    value={shippingAddress.phone}
                    onChange={e => setShippingAddress({ ...shippingAddress, phone: e.target.value })}
                    required
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:border-indigo-500 outline-none"
                    placeholder="০১XXXXXXXXX"
                  />
                </div>
                <div className="col-span-2">
                  <label className="text-xs font-medium text-gray-500 mb-1 block">ঠিকানা *</label>
                  <input
                    value={shippingAddress.address}
                    onChange={e => setShippingAddress({ ...shippingAddress, address: e.target.value })}
                    required
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:border-indigo-500 outline-none"
                    placeholder="বিস্তারিত ঠিকানা"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-500 mb-1 block">শহর *</label>
                  <input
                    value={shippingAddress.city}
                    onChange={e => setShippingAddress({ ...shippingAddress, city: e.target.value })}
                    required
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:border-indigo-500 outline-none"
                    placeholder="শহর"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-500 mb-1 block">জেলা</label>
                  <input
                    value={shippingAddress.state}
                    onChange={e => setShippingAddress({ ...shippingAddress, state: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:border-indigo-500 outline-none"
                    placeholder="জেলা"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-500 mb-1 block">পোস্ট কোড</label>
                  <input
                    value={shippingAddress.zip}
                    onChange={e => setShippingAddress({ ...shippingAddress, zip: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:border-indigo-500 outline-none"
                    placeholder="পোস্ট কোড"
                  />
                </div>
              </div>

              {/* Referrer Info (Optional) */}
              <div className="mt-6 pt-4 border-t border-gray-100">
                <h3 className="text-sm font-semibold text-gray-700 mb-3">রেফারকারীর তথ্য (ঐচ্ছিক)</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-medium text-gray-500 mb-1 block">রেফারকারীর নাম</label>
                    <input
                      value={shippingAddress.referrer_name}
                      onChange={e => setShippingAddress({ ...shippingAddress, referrer_name: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:border-indigo-500 outline-none"
                      placeholder="রেফারকারীর নাম"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-gray-500 mb-1 block">রেফারকারীর ফোন</label>
                    <input
                      value={shippingAddress.referrer_phone}
                      onChange={e => setShippingAddress({ ...shippingAddress, referrer_phone: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:border-indigo-500 outline-none"
                      placeholder="রেফারকারীর ফোন"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Payment */}
            <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100">
              <h2 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
                <CreditCard size={20} className="text-indigo-600" />
                পেমেন্ট
              </h2>
              {!stripePromise ? (
                <div className="bg-yellow-50 border border-yellow-200 p-4 rounded-xl">
                  <p className="text-yellow-800 text-sm">পেমেন্ট সিস্টেম সেটআপ করা হচ্ছে। অনুগ্রহ করে পরে আবার চেষ্টা করুন।</p>
                </div>
              ) : paymentError ? (
                <div className="bg-red-50 border border-red-200 p-4 rounded-xl">
                  <p className="text-red-800 text-sm">{paymentError}</p>
                </div>
              ) : clientSecret ? (
                <Elements stripe={stripePromise} options={{ clientSecret }}>
                  <PaymentForm onSuccess={handlePaymentSuccess} />
                </Elements>
              ) : (
                <div className="flex items-center justify-center py-8">
                  <div className="animate-spin w-8 h-8 border-4 border-indigo-200 border-t-indigo-600 rounded-full" />
                  <span className="ml-3 text-gray-500 text-sm">পেমেন্ট ফর্ম লোড হচ্ছে...</span>
                </div>
              )}
            </div>
          </div>

          {/* Right - Order Summary */}
          <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100 h-fit sticky top-24">
            <h2 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
              <ShieldCheck size={20} className="text-indigo-600" />
              অর্ডার সারাংশ
            </h2>
            <div className="space-y-3 mb-6">
              {cart.map(item => (
                <div key={item.product_id + (item.variant_id || '')} className="flex items-center gap-3 py-2">
                  <img
                    src={item.image || 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=100'}
                    alt={item.name}
                    className="w-14 h-14 object-cover rounded-lg"
                  />
                  <div className="flex-1">
                    <p className="text-sm font-medium text-gray-700 line-clamp-1">{item.name}</p>
                    <p className="text-xs text-gray-400">x{item.quantity}</p>
                  </div>
                  <span className="text-sm font-bold text-gray-700">
                    ৳{((item.price * item.quantity) / 100).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
            <div className="border-t border-gray-100 pt-4 space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">সাবটোটাল</span>
                <span>৳{(cartTotal / 100).toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">শিপিং</span>
                <span className="text-green-600 font-medium">ফ্রি</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">ট্যাক্স</span>
                <span>৳0.00</span>
              </div>
              {totalPvPoints > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">PV পয়েন্ট</span>
                  <span className="text-green-600 font-bold">{totalPvPoints} PV</span>
                </div>
              )}
              <div className="border-t border-gray-100 pt-3 flex justify-between">
                <span className="font-bold text-gray-900">মোট</span>
                <span className="font-bold text-xl text-indigo-700">৳{(total / 100).toLocaleString()}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
      <Footer />
    </div>
  );
}
