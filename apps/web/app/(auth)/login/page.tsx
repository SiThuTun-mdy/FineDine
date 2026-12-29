"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import LanguageSwitcher from '@/components/LanguageSwitcher'
import { useTranslations } from 'next-intl'
import { useServerMessage } from '@/lib/useServerMessage'

export default function LoginPage() {
  const tr = useTranslations('app');
  const say = useServerMessage();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const supabase = createClient();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", data.user.id)
      .maybeSingle();

    if (!profileError && (!profile || profile.role === "customer")) {
      // Local: their invitation page may be open and waiting in the same or another browser
      await supabase.auth.signOut({ scope: "local" });
      setError("Your account is not active yet. Ask your restaurant owner to approve it.");
      setLoading(false);
      return;
    }

    router.push("/");
    router.refresh();
  };

  return (
    <div className="min-h-screen bg-sky-50 flex items-center justify-center">
      <div className="w-full max-w-md px-6">
        <div className="flex justify-end mb-4">
          <LanguageSwitcher />
        </div>

        {/* Logo/Brand */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center mb-4">
            <Image
              src="/logo.png"
              alt={tr('logoLabel')}
              width={150}
              height={150}
              className="drop-shadow-[0_4px_24px_rgba(5,35,79,0.15)]"
              priority
            />
          </div>
          <h1 className="text-3xl font-bold text-gray-900 tracking-tight">
            {tr('loginTitle')}
          </h1>
          <p className="text-gray-500 mt-2">{tr('signInPrompt')}</p>
        </div>

        {/* Login card */}
        <div className="bg-white border border-black/[0.06] rounded-2xl p-5 sm:p-8 shadow-lg shadow-black/5">
          <form onSubmit={handleLogin} className="space-y-5">
            {error && (
              <div className="p-4 bg-red-50 border border-red-200 rounded-xl">
                <p className="text-red-600 text-sm">{say(error)}</p>
              </div>
            )}

            <div className="space-y-2">
              <label
                htmlFor="email"
                className="text-gray-700 text-sm font-medium"
              >
                {tr('email')}
              </label>
              <Input
                id="email"
                type="email"
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="bg-gray-50 border-gray-200 text-gray-900 placeholder:text-gray-400 focus:border-brand-orange focus:ring-brand-orange/30 h-12"
                required
              />
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-x-3">
                <label
                  htmlFor="password"
                  className="text-gray-700 text-sm font-medium"
                >
                  {tr('password')}
                </label>
                <Link
                  href="/auth/forgot-password"
                  className="flex min-h-11 items-center text-sm text-brand-orange hover:underline"
                >
                  {tr('forgotPassword')}
                </Link>
              </div>
              <Input
                id="password"
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="bg-gray-50 border-gray-200 text-gray-900 placeholder:text-gray-400 focus:border-brand-orange focus:ring-brand-orange/30 h-12"
                required
              />
            </div>

            <Button
              type="submit"
              className="w-full bg-brand-orange hover:bg-brand-orange/90 text-white font-semibold h-12 rounded-xl transition-all duration-200 hover:shadow-[0_0_20px_rgba(254,116,15,0.3)] group"
              disabled={loading}
            >
              {loading ? (
                <div className="flex items-center gap-2">
                  <div className="h-5 w-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  {tr('signingIn')}
                </div>
              ) : (
                <span className="flex items-center justify-center gap-2">
                  {tr('signIn')}
                  <ArrowRight className="h-4 w-4 group-hover:translate-x-1 transition-transform" />
                </span>
              )}
            </Button>
          </form>
        </div>

        {/* Footer */}
        <p className="text-center text-gray-400 text-xs mt-6">
          {tr('tagline')}
        </p>
        <div className="text-center text-xs mt-2 flex flex-col items-center">
          <Link href="/qa-manual" className="flex min-h-11 items-center justify-center px-2 text-brand-orange hover:underline">
            {tr('demoGuide')}
          </Link>
          <Link href="/user-manual" className="flex min-h-11 items-center justify-center px-2 text-brand-orange hover:underline">
            {tr('userManual')}
          </Link>
        </div>
      </div>
    </div>
  );
}
