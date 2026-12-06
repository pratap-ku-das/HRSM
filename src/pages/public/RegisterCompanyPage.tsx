import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import { openRazorpayCheckout } from '../../utils/razorpay';
import { 
  Building2, User, Shield, CheckCircle2, ArrowRight, ArrowLeft, 
  Sparkles, Check, Globe, Phone, MapPin, Briefcase, Users as UsersIcon,
  Lock, Mail, Award, CreditCard, Calendar, AlertCircle
} from 'lucide-react';
import { BrandCredit } from '../../components/BrandCredit';
import { ProductLogo } from '../../components/ProductLogo';
import { AuthShowcase } from '../../components/AuthShowcase';

interface RegisterCompanyPageProps {
  onNavigateToLogin: () => void;
  onNavigateToLanding: () => void;
  onRegistrationComplete: (initialView?: 'dashboard' | 'billing') => void;
}

export const RegisterCompanyPage: React.FC<RegisterCompanyPageProps> = ({
  onNavigateToLogin,
  onNavigateToLanding,
  onRegistrationComplete,
}) => {
  const { registerCompany } = useAuth();
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Step 1: Company details
  const [companyName, setCompanyName] = useState<string>('');
  const [companyEmail, setCompanyEmail] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [address, setAddress] = useState<string>('');
  const [industry, setIndustry] = useState<string>('Software & Technology');
  const [size, setSize] = useState<string>('11-50');

  // Step 2: Admin details
  const [adminName, setAdminName] = useState<string>('');
  const [adminEmail, setAdminEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');

  // Step 3: Plan & Workspace details
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>(() => {
    try {
      const pre = sessionStorage.getItem('orbithr:preselected_plan');
      if (pre && pre.endsWith('_YEARLY')) return 'yearly';
    } catch {}
    return 'yearly';
  });

  const [selectedTier, setSelectedTier] = useState<'STARTER' | 'GROWTH' | 'BUSINESS'>(() => {
    try {
      const pre = sessionStorage.getItem('orbithr:preselected_plan');
      if (pre?.startsWith('BUSINESS')) return 'BUSINESS';
      if (pre?.startsWith('GROWTH')) return 'GROWTH';
    } catch {}
    return 'STARTER';
  });

  const selectedPlan = (billingCycle === 'yearly' ? `${selectedTier}_YEARLY` : selectedTier) as
    | 'STARTER'
    | 'GROWTH'
    | 'BUSINESS'
    | 'STARTER_YEARLY'
    | 'GROWTH_YEARLY'
    | 'BUSINESS_YEARLY';

  const [workspaceSlug, setWorkspaceSlug] = useState<string>('');
  const [paymentMode, setPaymentMode] = useState<'TRIAL_AUTOPAY' | 'PAY_NOW'>('TRIAL_AUTOPAY');
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [stepError, setStepError] = useState<string | null>(null);

  const planPrices: Record<string, number> = {
    STARTER: 299,
    GROWTH: 799,
    BUSINESS: 1199,
    ENTERPRISE: 1199,
    STARTER_YEARLY: 3199,
    GROWTH_YEARLY: 7999,
    BUSINESS_YEARLY: 11999,
  };

  const trialEndDateStr = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  })();

  const handleCompanyNameChange = (val: string) => {
    setCompanyName(val);
    setWorkspaceSlug(val.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-'));
  };

  const isValidEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  const handleStep1Next = () => {
    if (companyName.trim().length < 2) {
      setStepError('Please enter your company name (at least 2 characters).');
      return;
    }
    if (!isValidEmail(companyEmail)) {
      setStepError('Please enter a valid official company email address.');
      return;
    }
    setStepError(null);
    setCurrentStep(2);
  };

  const handleStep2Next = () => {
    if (adminName.trim().length < 2) {
      setStepError('Please enter the administrator full name.');
      return;
    }
    if (!isValidEmail(adminEmail)) {
      setStepError('Please enter a valid administrator login email.');
      return;
    }
    if (password.length < 10) {
      setStepError('Administrator password must contain at least 10 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setStepError('Password and Confirm Password do not match.');
      return;
    }
    setStepError(null);
    setCurrentStep(3);
  };

  const handleCompleteRegistration = async () => {
    setIsSubmitting(true);
    setCheckoutError(null);
    setStepError(null);

    try {
      const regResult = await registerCompany(
        {
          name: companyName.trim(),
          email: (companyEmail || adminEmail).trim(),
          phone: phone.trim(),
          address: address.trim(),
          industry: industry,
          size: size,
          workspaceSlug: workspaceSlug.trim() || undefined,
        } as any,
        {
          fullName: adminName.trim(),
          email: adminEmail.trim(),
          password,
        },
        selectedPlan,
        { paymentMode }
      );

      let needsBillingCompletion = false;

      // Open Razorpay Checkout modal for UPI Autopay mandate or instant payment
      if (regResult?.checkout?.subscriptionId || regResult?.checkout?.orderId) {
        try {
          const checkoutOpts = regResult.checkout;
          const isTrial = paymentMode === 'TRIAL_AUTOPAY';
          const rzpResponse = await openRazorpayCheckout({
            key: checkoutOpts.keyId,
            subscription_id: checkoutOpts.subscriptionId,
            order_id: checkoutOpts.orderId,
            amount: checkoutOpts.orderId ? checkoutOpts.amount : undefined,
            currency: checkoutOpts.currency || 'INR',
            name: 'OrbitHR',
            description: isTrial
              ? `${checkoutOpts.planName} - 14-Day Free Trial (UPI Autopay)`
              : `${checkoutOpts.planName} Subscription`,
            prefill: {
              name: adminName,
              email: adminEmail,
              contact: phone,
            },
            theme: { color: '#4f46e5' },
          });

          // Verify signature on backend
          await api.verifySubscriptionPayment({
            razorpay_payment_id: rzpResponse.razorpay_payment_id,
            razorpay_subscription_id: rzpResponse.razorpay_subscription_id || checkoutOpts.subscriptionId,
            razorpay_order_id: rzpResponse.razorpay_order_id || checkoutOpts.orderId,
            razorpay_signature: rzpResponse.razorpay_signature,
          });
        } catch (checkoutErr: any) {
          console.warn('[REGISTRATION_CHECKOUT_DISMISSED]', checkoutErr?.message);
          if (paymentMode === 'PAY_NOW') {
            needsBillingCompletion = true;
          }
        }
      } else if (paymentMode === 'PAY_NOW') {
        needsBillingCompletion = true;
      }

      setIsSubmitting(false);
      onRegistrationComplete(needsBillingCompletion ? 'billing' : 'dashboard');
    } catch (err: any) {
      setIsSubmitting(false);
      setCheckoutError(err?.message || 'Failed to complete registration.');
    }
  };

  return (
    <div className="auth-screen min-h-screen bg-slate-950 flex flex-col justify-center py-12 px-4 sm:px-6 lg:ml-[43vw] lg:px-10 font-sans selection:bg-brand-500 selection:text-white relative">
      <AuthShowcase mode="register" />
      {/* Background glow */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[450px] bg-gradient-to-tr from-brand-600/15 via-purple-600/15 to-transparent blur-[140px] pointer-events-none rounded-full" />

      {/* Header */}
      <div className="sm:mx-auto sm:w-full sm:max-w-2xl text-center mb-8">
        <button
          onClick={onNavigateToLanding}
          className="inline-flex items-center rounded-2xl bg-white/95 px-5 py-2 shadow-xl shadow-indigo-950/25 hover:opacity-95 transition-opacity"
        >
          <ProductLogo className="h-20 w-64" />
        </button>
        <h2 className="mt-4 text-3xl font-extrabold tracking-tight text-white">
          Create Your Company Workspace
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          Deploy an isolated, multi-tenant HRMS portal with workforce, attendance, and payroll in 3 easy steps.
        </p>

        {/* Multi-Step Indicator */}
        <div className="mt-8 max-w-md mx-auto grid grid-cols-3 gap-2 text-xs">
          <div className={`p-2.5 rounded-xl border transition-all flex items-center space-x-2 ${
            currentStep >= 1 ? 'bg-brand-500/15 border-brand-500 text-white' : 'bg-slate-900 border-slate-800 text-slate-500'
          }`}>
            <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
              currentStep > 1 ? 'bg-brand-500 text-white' : 'bg-slate-800 text-slate-300'
            }`}>
              {currentStep > 1 ? <Check className="w-3 h-3" /> : '1'}
            </div>
            <span className="font-semibold truncate">Company</span>
          </div>

          <div className={`p-2.5 rounded-xl border transition-all flex items-center space-x-2 ${
            currentStep >= 2 ? 'bg-brand-500/15 border-brand-500 text-white' : 'bg-slate-900 border-slate-800 text-slate-500'
          }`}>
            <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
              currentStep > 2 ? 'bg-brand-500 text-white' : 'bg-slate-800 text-slate-300'
            }`}>
              {currentStep > 2 ? <Check className="w-3 h-3" /> : '2'}
            </div>
            <span className="font-semibold truncate">Admin</span>
          </div>

          <div className={`p-2.5 rounded-xl border transition-all flex items-center space-x-2 ${
            currentStep >= 3 ? 'bg-brand-500/15 border-brand-500 text-white' : 'bg-slate-900 border-slate-800 text-slate-500'
          }`}>
            <div className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold bg-slate-800 text-slate-300">
              3
            </div>
            <span className="font-semibold truncate">Plan & Launch</span>
          </div>
        </div>
      </div>

      {/* Card Body */}
      <div className="sm:mx-auto sm:w-full sm:max-w-2xl">
        <div className="auth-form-card bg-slate-900/90 backdrop-blur-xl py-8 px-6 sm:px-10 border border-slate-800 rounded-3xl shadow-2xl space-y-6">
          {/* STEP 1: Company Profile */}
          {currentStep === 1 && (
            <div className="space-y-4 animate-fade-in text-xs">
              <div className="pb-3 border-b border-slate-800">
                <h3 className="text-sm font-bold text-white">Step 1: Company Information</h3>
                <p className="text-slate-400 text-[11px] mt-0.5">Tell us about your organization to setup your workspace profile.</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Company Name *</label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={companyName}
                      onChange={(e) => handleCompanyNameChange(e.target.value)}
                      placeholder="e.g. Acme Innovations Corp"
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-brand-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-300 font-medium mb-1">Company Official Email *</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={companyEmail}
                      onChange={(e) => setCompanyEmail(e.target.value)}
                      placeholder="contact@acme.com"
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-brand-500"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Phone Number</label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-brand-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-300 font-medium mb-1">Industry Sector</label>
                  <div className="relative">
                    <Briefcase className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <select
                      value={industry}
                      onChange={(e) => setIndustry(e.target.value)}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-white focus:outline-none focus:border-brand-500"
                    >
                      <option>Software & Technology</option>
                      <option>Healthcare & Biotech</option>
                      <option>Financial Services & FinTech</option>
                      <option>E-Commerce & Retail</option>
                      <option>Manufacturing & Logistics</option>
                      <option>Consulting & Professional Services</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Company Size (Headcount)</label>
                  <div className="relative">
                    <UsersIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <select
                      value={size}
                      onChange={(e) => setSize(e.target.value)}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-white focus:outline-none focus:border-brand-500"
                    >
                      <option>1-10 employees</option>
                      <option>11-50 employees</option>
                      <option>51-200 employees</option>
                      <option>201-500 employees</option>
                      <option>500+ employees</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-slate-300 font-medium mb-1">Headquarters Address</label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Bengaluru, Karnataka, India"
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-brand-500"
                    />
                  </div>
                </div>
              </div>

              {stepError && (
                <div role="alert" className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{stepError}</span>
                </div>
              )}

              <div className="pt-4 flex justify-end">
                <button
                  type="button"
                  onClick={handleStep1Next}
                  disabled={!companyName.trim() || !companyEmail.trim()}
                  className="px-6 py-2.5 bg-gradient-to-r from-brand-500 to-indigo-600 hover:from-brand-600 hover:to-indigo-700 disabled:opacity-50 text-white rounded-xl font-bold flex items-center space-x-1.5 shadow-md shadow-brand-500/20"
                >
                  <span>Next: Admin Account</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: Super Admin Details */}
          {currentStep === 2 && (
            <div className="space-y-4 animate-fade-in text-xs">
              <div className="pb-3 border-b border-slate-800">
                <h3 className="text-sm font-bold text-white">Step 2: Super Admin / HR Executive Setup</h3>
                <p className="text-slate-400 text-[11px] mt-0.5">This person will be granted full administrative authority over this workspace.</p>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">Admin Full Name *</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="Sarah Jenkins"
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-brand-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">Admin Login Email *</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="sarah.jenkins@company.com"
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-brand-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Create Password *</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-brand-500 font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-300 font-medium mb-1">Confirm Password *</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-brand-500 font-mono"
                    />
                  </div>
                </div>
              </div>

              {stepError && (
                <div role="alert" className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{stepError}</span>
                </div>
              )}

              <div className="pt-4 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => { setStepError(null); setCurrentStep(1); }}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-medium flex items-center space-x-1.5"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back</span>
                </button>

                <button
                  type="button"
                  onClick={handleStep2Next}
                  disabled={!adminName.trim() || !adminEmail.trim() || !password || !confirmPassword}
                  className="px-6 py-2.5 bg-gradient-to-r from-brand-500 to-indigo-600 hover:from-brand-600 hover:to-indigo-700 disabled:opacity-50 text-white rounded-xl font-bold flex items-center space-x-1.5 shadow-md shadow-brand-500/20"
                >
                  <span>Next: Plan & Subdomain</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: Plan & Subdomain */}
          {currentStep === 3 && (
            <div className="space-y-5 animate-fade-in text-xs">
              <div className="pb-3 border-b border-slate-800">
                <h3 className="text-sm font-bold text-white">Step 3: Plan & Isolated Subdomain</h3>
                <p className="text-slate-400 text-[11px] mt-0.5">Select a tier and verify your dedicated tenant URL.</p>
              </div>

              {/* Workspace Subdomain URL Preview */}
              <div>
                <label className="block text-slate-300 font-medium mb-1">Your Isolated Workspace URL</label>
                <div className="flex items-center rounded-xl bg-slate-800 border border-slate-700 overflow-hidden">
                  <span className="pl-3 text-slate-400 font-mono text-[11px]">https://</span>
                  <input
                    type="text"
                    value={workspaceSlug}
                    onChange={(e) => setWorkspaceSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                    placeholder="my-company"
                    className="flex-1 bg-transparent px-1 py-2 text-brand-300 font-mono text-xs focus:outline-none"
                  />
                  <span className="pr-3 text-slate-400 font-mono text-[11px]">.hrms.io</span>
                </div>
              </div>

              {/* Plan Choice Cards */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-slate-300 font-medium">Select Subscription Plan</label>
                  <div className="inline-flex items-center bg-slate-800 p-0.5 rounded-lg border border-slate-700">
                    <button
                      type="button"
                      onClick={() => setBillingCycle('monthly')}
                      className={`px-3 py-1 text-[11px] rounded-md font-semibold transition-all ${
                        billingCycle === 'monthly' ? 'bg-brand-600 text-white shadow' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Monthly
                    </button>
                    <button
                      type="button"
                      onClick={() => setBillingCycle('yearly')}
                      className={`px-3 py-1 text-[11px] rounded-md font-semibold transition-all flex items-center gap-1.5 ${
                        billingCycle === 'yearly' ? 'bg-brand-600 text-white shadow' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <span>Yearly</span>
                      <span className="text-[9px] bg-emerald-500/20 text-emerald-300 px-1 rounded border border-emerald-500/40 font-bold">
                        20% OFF
                      </span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  {/* Starter */}
                  <div
                    onClick={() => setSelectedTier('STARTER')}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                      selectedTier === 'STARTER'
                        ? 'bg-brand-500/15 border-brand-500 ring-1 ring-brand-500/50'
                        : 'bg-slate-800/60 border-slate-700/60 hover:bg-slate-800'
                    }`}
                  >
                    <div className="font-bold text-white flex items-center justify-between">
                      <span>Starter</span>
                      {billingCycle === 'yearly' && (
                        <span className="text-[9px] bg-emerald-500/20 text-emerald-300 px-1 rounded font-bold">
                          -20%
                        </span>
                      )}
                    </div>
                    {billingCycle === 'monthly' ? (
                      <div className="text-brand-300 font-mono font-bold mt-1">
                        ₹299<span className="text-[10px] text-slate-400 font-normal">/mo</span>
                      </div>
                    ) : (
                      <div className="text-brand-300 font-mono font-bold mt-1">
                        ₹3,199<span className="text-[10px] text-slate-400 font-normal">/yr</span>
                        <div className="text-[9px] text-slate-400 font-normal"><del>₹3,999</del> (~₹266/mo)</div>
                      </div>
                    )}
                    <div className="text-[10px] text-slate-400 mt-1">Up to 25 staff</div>
                  </div>

                  {/* Growth */}
                  <div
                    onClick={() => setSelectedTier('GROWTH')}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                      selectedTier === 'GROWTH'
                        ? 'bg-brand-500/15 border-brand-500 ring-1 ring-brand-500/50'
                        : 'bg-slate-800/60 border-slate-700/60 hover:bg-slate-800'
                    }`}
                  >
                    <div className="font-bold text-white flex items-center justify-between">
                      <span>Growth</span>
                      <span className="text-[9px] bg-brand-500 text-white px-1 rounded font-bold">TOP</span>
                    </div>
                    {billingCycle === 'monthly' ? (
                      <div className="text-brand-300 font-mono font-bold mt-1">
                        ₹799<span className="text-[10px] text-slate-400 font-normal">/mo</span>
                      </div>
                    ) : (
                      <div className="text-brand-300 font-mono font-bold mt-1">
                        ₹7,999<span className="text-[10px] text-slate-400 font-normal">/yr</span>
                        <div className="text-[9px] text-slate-400 font-normal"><del>₹9,999</del> (~₹666/mo)</div>
                      </div>
                    )}
                    <div className="text-[10px] text-slate-400 mt-1">Up to 100 staff</div>
                  </div>

                  {/* Business */}
                  <div
                    onClick={() => setSelectedTier('BUSINESS')}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                      selectedTier === 'BUSINESS'
                        ? 'bg-brand-500/15 border-brand-500 ring-1 ring-brand-500/50'
                        : 'bg-slate-800/60 border-slate-700/60 hover:bg-slate-800'
                    }`}
                  >
                    <div className="font-bold text-white flex items-center justify-between">
                      <span>Business</span>
                      {billingCycle === 'yearly' && (
                        <span className="text-[9px] bg-emerald-500/20 text-emerald-300 px-1 rounded font-bold">
                          -20%
                        </span>
                      )}
                    </div>
                    {billingCycle === 'monthly' ? (
                      <div className="text-brand-300 font-mono font-bold mt-1">
                        ₹1,199<span className="text-[10px] text-slate-400 font-normal">/mo</span>
                      </div>
                    ) : (
                      <div className="text-brand-300 font-mono font-bold mt-1">
                        ₹11,999<span className="text-[10px] text-slate-400 font-normal">/yr</span>
                        <div className="text-[9px] text-slate-400 font-normal"><del>₹14,999</del> (~₹999/mo)</div>
                      </div>
                    )}
                    <div className="text-[10px] text-slate-400 mt-1">Unlimited staff</div>
                  </div>
                </div>
              </div>

              {/* Autopay & Billing Options */}
              <div className="space-y-2">
                <label className="block text-slate-300 font-medium mb-1">Billing & Mandate Setup</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Option 1: 14-Day Free Trial with UPI Autopay */}
                  <div
                    onClick={() => setPaymentMode('TRIAL_AUTOPAY')}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                      paymentMode === 'TRIAL_AUTOPAY'
                        ? 'bg-brand-500/15 border-brand-500 ring-1 ring-brand-500/50'
                        : 'bg-slate-800/60 border-slate-700/60 hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white text-xs flex items-center space-x-1.5">
                        <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                        <span>14-Day Free Trial</span>
                      </span>
                      <span className="text-[9px] bg-emerald-500/20 text-emerald-300 px-1.5 py-0.5 rounded font-bold border border-emerald-500/30">
                        RECOMMENDED
                      </span>
                    </div>
                    <div className="text-emerald-400 font-semibold text-xs mt-1.5">₹0 Charged Today</div>
                    <p className="text-[10px] text-slate-400 mt-1 leading-snug">
                      Authorize UPI Autopay (GPay, PhonePe, Paytm) or Card. Automatic recurring deduction begins on {trialEndDateStr}. Cancel anytime.
                    </p>
                  </div>

                  {/* Option 2: Pay & Activate Instantly */}
                  <div
                    onClick={() => setPaymentMode('PAY_NOW')}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                      paymentMode === 'PAY_NOW'
                        ? 'bg-brand-500/15 border-brand-500 ring-1 ring-brand-500/50'
                        : 'bg-slate-800/60 border-slate-700/60 hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white text-xs flex items-center space-x-1.5">
                        <CreditCard className="w-3.5 h-3.5 text-brand-400" />
                        <span>Pay & Activate Now</span>
                      </span>
                    </div>
                    <div className="text-brand-300 font-semibold text-xs mt-1.5">
                      ₹{planPrices[selectedPlan]?.toLocaleString('en-IN') || '299'}
                      <span className="text-[10px] text-slate-400 font-normal">
                        {' '}{billingCycle === 'yearly' ? 'today (covers 1 full year)' : 'today (covers month 1)'}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1 leading-snug">
                      {billingCycle === 'yearly'
                        ? 'Pay annual license upfront with 20% launch discount. Renews yearly via Razorpay.'
                        : 'Pay month 1 now. Automatically renews monthly via Razorpay.'}
                    </p>
                  </div>
                </div>
              </div>

              {checkoutError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{checkoutError}</span>
                </div>
              )}

              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 text-[11px] text-slate-400 space-y-1">
                <div className="font-semibold text-slate-300 flex items-center space-x-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Auto-Provisioned Defaults on Launch:</span>
                </div>
                <div>• Pre-configured standard departments (Executive, Engineering, HR)</div>
                <div>• Pre-seeded statutory leave policies (Annual, Sick, Casual)</div>
                <div>• Initialized attendance calendar & audit log stream</div>
              </div>

              <div className="pt-3 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setCurrentStep(2)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-medium flex items-center space-x-1.5"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back</span>
                </button>

                <button
                  type="button"
                  onClick={handleCompleteRegistration}
                  disabled={isSubmitting}
                  className="px-6 py-2.5 bg-gradient-to-r from-brand-500 via-indigo-600 to-purple-600 hover:from-brand-600 hover:via-indigo-700 hover:to-purple-700 text-white rounded-xl font-bold flex items-center space-x-2 shadow-lg shadow-brand-500/25"
                >
                  {isSubmitting ? (
                    <div className="flex items-center space-x-2">
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Provisioning Workspace...</span>
                    </div>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>{paymentMode === 'TRIAL_AUTOPAY' ? 'Start 14-Day Free Trial (Setup Autopay)' : `Pay ₹${planPrices[selectedPlan] || 299} & Activate Workspace`}</span>
                    </>
                  )}
                </button>
              </div>
              <p className="text-xs leading-5 text-slate-400">
                {paymentMode === 'TRIAL_AUTOPAY'
                  ? `With Autopay, ₹${(planPrices[selectedPlan] || 299).toLocaleString('en-IN')} is charged automatically when your 14-day trial ends unless you cancel from Billing before then. `
                  : ''}
                By continuing you agree to the{' '}
                <a href="/terms" target="_blank" rel="noreferrer" className="text-brand-400 hover:text-brand-300 underline">Terms & Conditions</a>,{' '}
                <a href="/privacy" target="_blank" rel="noreferrer" className="text-brand-400 hover:text-brand-300 underline">Privacy Policy</a> and{' '}
                <a href="/refund-policy" target="_blank" rel="noreferrer" className="text-brand-400 hover:text-brand-300 underline">Cancellation & Refund Policy</a>.
              </p>
            </div>
          )}

          {/* Bottom Login link */}
          <div className="text-center pt-2 border-t border-slate-800">
            <p className="text-xs text-slate-400">
              Already registered?{' '}
              <button
                onClick={onNavigateToLogin}
                className="text-brand-400 hover:text-brand-300 font-semibold"
              >
                Sign In to existing workspace
              </button>
            </p>
            <BrandCredit className="mt-4" />
          </div>
        </div>
      </div>
    </div>
  );
};
