import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { GoogleLogin, CredentialResponse } from '@react-oauth/google';
import FloatingParticles from '@/components/FloatingParticles';
import { Code2 } from 'lucide-react';
import { animate } from 'animejs';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/context/AuthContext';

const Auth = () => {
  const navigate = useNavigate();
  const cardRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();
  const { login, isAuthenticated } = useAuth();

  useEffect(() => {
    // Redirect if already authenticated
    if (isAuthenticated) {
      navigate('/projects');
    }
  }, [isAuthenticated, navigate]);

  useEffect(() => {
    if (cardRef.current) {
      animate(cardRef.current, {
        translateY: [30, 0],
        opacity: [0, 1],
        duration: 800,
        ease: 'outExpo'
      });
    }
  }, []);

  const handleGoogleSuccess = async (credentialResponse: CredentialResponse) => {
    try {
      if (!credentialResponse.credential) {
        throw new Error('No credential received from Google');
      }

      toast({
        title: "Signing in...",
        description: "Verifying your Google account",
      });

      await login(credentialResponse.credential);

      toast({
        title: "Welcome!",
        description: "Successfully signed in with Google",
      });

      navigate('/projects');
    } catch (error: any) {
      console.error('Google auth error:', error);
      toast({
        title: "Authentication Failed",
        description: error.message || "Failed to sign in with Google. Please try again.",
        variant: "destructive",
      });
    }
  };

  const handleGoogleError = () => {
    toast({
      title: "Authentication Failed",
      description: "Failed to sign in with Google. Please try again.",
      variant: "destructive",
    });
  };

  return (
    <div className="min-h-screen relative flex items-center justify-center p-4">
      <FloatingParticles />

      <div ref={cardRef} className="relative z-10 w-full max-w-md" style={{ opacity: 0 }}>
        <div className="p-8 rounded-2xl border border-border bg-gradient-card backdrop-blur-xl">
          {/* Logo */}
          <div className="flex justify-center mb-8">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-gradient-primary flex items-center justify-center glow-primary">
                <Code2 className="w-7 h-7 text-primary-foreground" />
              </div>
              <span className="text-2xl font-bold text-gradient">Uncertainty Visualizer</span>
            </div>
          </div>

          {/* Heading */}
          <div className="text-center mb-8">
            <h1 className="text-2xl font-bold mb-2">Welcome Back</h1>
            <p className="text-muted-foreground">
              Sign in to access your Monte Carlo simulation workspace
            </p>
          </div>

          {/* Google Sign In Button */}
          <div className="flex justify-center">
            <GoogleLogin
              onSuccess={handleGoogleSuccess}
              onError={handleGoogleError}
              useOneTap
              theme="filled_blue"
              size="large"
              text="continue_with"
              shape="rectangular"
            />
          </div>

          {/* Terms */}
          <p className="text-xs text-muted-foreground text-center mt-6">
            By signing in, you agree to our Terms of Service and Privacy Policy
          </p>
        </div>

        {/* Decorative elements */}
        <div className="absolute -inset-1 bg-gradient-primary rounded-2xl opacity-20 blur-xl -z-10" />
      </div>
    </div>
  );
};

export default Auth;

