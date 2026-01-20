import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { setSession } from "@/lib/auth";
import { exchangeAuthCode, sendEmailOtp, verifyEmailOtp } from "@/lib/api";

const Login = () => {
  const navigate = useNavigate();
  const { toast } = useToast();

  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const canSend = useMemo(() => email.trim().length >= 3 && !busy, [email, busy]);
  const canVerify = useMemo(() => email.trim().length >= 3 && token.trim().length >= 1 && !busy, [email, token, busy]);

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      // 1) Handle implicit-flow redirect fragments like:
      //    #access_token=...&refresh_token=...&expires_in=...&token_type=bearer
      // 2) Handle error fragments like:
      //    #error=access_denied&error_code=otp_expired&error_description=...
      const hash = window.location.hash.startsWith("#") ? window.location.hash.slice(1) : window.location.hash;
      const hashParams = new URLSearchParams(hash);

      const errorCode = hashParams.get("error_code");
      const errorDescription = hashParams.get("error_description");
      if (errorCode && !cancelled) {
        toast({
          title: "Magic link failed",
          description: errorDescription ?? errorCode,
          variant: "destructive",
        });
        window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
        return;
      }

      const accessToken = hashParams.get("access_token");
      const refreshToken = hashParams.get("refresh_token");
      if (accessToken && refreshToken && !cancelled) {
        setSession({ access_token: accessToken, refresh_token: refreshToken });
        window.history.replaceState({}, document.title, window.location.pathname);
        navigate("/", { replace: true });
        return;
      }

      // PKCE/code flow: /login?code=...
      const searchParams = new URLSearchParams(window.location.search);
      const code = searchParams.get("code");
      if (code && !cancelled) {
        try {
          const resp = await exchangeAuthCode(code);
          setSession({
            access_token: resp.session.access_token,
            refresh_token: resp.session.refresh_token,
          });
          window.history.replaceState({}, document.title, window.location.pathname);
          navigate("/", { replace: true });
        } catch (e) {
          toast({
            title: "Magic link failed",
            description: e instanceof Error ? e.message : "Unknown error",
            variant: "destructive",
          });
        }
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [navigate, toast]);

  const onSend = async () => {
    setBusy(true);
    try {
      await sendEmailOtp(email.trim());
      setOtpSent(true);
      toast({
        title: "OTP sent",
        description: "Check your email for the code and paste it here.",
      });
    } catch (e) {
      toast({
        title: "Failed to send OTP",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };

  const onVerify = async () => {
    setBusy(true);
    try {
      const resp = await verifyEmailOtp(email.trim(), token.trim());
      setSession({
        access_token: resp.session.access_token,
        refresh_token: resp.session.refresh_token,
      });
      navigate("/", { replace: true });
    } catch (e) {
      toast({
        title: "OTP verification failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Sign in</CardTitle>
          <CardDescription>
            Enter your email to get a one-time code. The frontend only talks to the backend.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <label className="text-sm text-foreground">Email</label>
            <Input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              disabled={busy}
            />
          </div>

          {!otpSent ? (
            <Button className="w-full" onClick={onSend} disabled={!canSend}>
              Send OTP
            </Button>
          ) : (
            <>
              <div className="space-y-2">
                <label className="text-sm text-foreground">OTP</label>
                <Input
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="Enter the code from your email"
                  inputMode="numeric"
                  disabled={busy}
                />
              </div>
              <Button className="w-full" onClick={onVerify} disabled={!canVerify}>
                Verify & Continue
              </Button>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default Login;
