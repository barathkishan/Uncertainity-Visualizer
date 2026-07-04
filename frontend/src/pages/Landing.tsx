import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { GoogleLogin, CredentialResponse } from '@react-oauth/google';
import ThreeBackground from '@/components/ThreeBackground';
import Navbar from '@/components/Navbar';
import { Code2, Zap, BarChart3, Cpu, CheckCircle2 } from 'lucide-react';
import { animate, stagger } from 'animejs';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/context/AuthContext';

const Landing = () => {
  const navigate = useNavigate();
  const heroRef = useRef<HTMLDivElement>(null);
  const featuresRef = useRef<HTMLDivElement>(null);
  const loginCardRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();
  const { login, isAuthenticated } = useAuth();

  useEffect(() => {
    if (isAuthenticated) {
      navigate('/projects');
    }
  }, [isAuthenticated, navigate]);

  useEffect(() => {
    // Hero animation with better easing
    if (heroRef.current) {
      animate(heroRef.current.querySelectorAll('.animate-in'), {
        translateY: [60, 0],
        opacity: [0, 1],
        delay: stagger(120),
        duration: 1200,
        easing: 'easeOutExpo'
      });
    }

    // Features animation with entrance from left
    if (featuresRef.current) {
      animate(featuresRef.current.querySelectorAll('.feature-item'), {
        translateX: [-40, 0],
        opacity: [0, 1],
        delay: stagger(100, { start: 400 }),
        duration: 1000,
        easing: 'easeOutExpo'
      });
    }

    // Login card animation with scale
    if (loginCardRef.current) {
      animate(loginCardRef.current, {
        scale: [0.95, 1],
        opacity: [0, 1],
        duration: 1200,
        delay: 300,
        easing: 'easeOutExpo'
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

  const features = [
    {
      icon: Code2,
      title: 'Monaco Editor',
      description: 'Professional-grade code editor with syntax highlighting and IntelliSense'
    },
    {
      icon: Cpu,
      title: 'Multi-Worker Execution',
      description: 'Configure parallel workers for distributed code execution'
    },
    {
      icon: Zap,
      title: 'Real-time WebSockets',
      description: 'Live streaming of execution results through WebSocket connections'
    },
    {
      icon: BarChart3,
      title: 'Live Visualization',
      description: 'Beautiful real-time graphs and charts for your execution data'
    }
  ];

  return (
    <div className="min-h-screen relative overflow-hidden">
      <ThreeBackground />
      <Navbar />

      {/* Hero Section with Split Layout */}
      <section className="relative z-10 pt-32 pb-20 px-4">
        <div className="container mx-auto max-w-[1728px]">
          <div className="grid lg:grid-cols-2 gap-12 items-center">
            {/* Left Side - Features */}
            <div ref={heroRef} className="space-y-8">
              <div className="animate-in" style={{ opacity: 0 }}>
                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-border bg-card/50 backdrop-blur-sm mb-6">
                  <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                  <span className="text-sm text-muted-foreground">Real-time Code Execution Platform</span>
                </div>
              </div>

              <h1 className="animate-in text-5xl md:text-6xl font-bold leading-tight" style={{ opacity: 0 }}>
                Execute Code with
                <span className="text-gradient block">Antigravity Speed</span>
              </h1>

              <p className="animate-in text-xl text-muted-foreground max-w-xl" style={{ opacity: 0 }}>
                Write, execute, and visualize your code in real-time.
                Powered by multi-worker architecture and live WebSocket streaming.
              </p>

              {/* Feature List */}
              <div ref={featuresRef} className="space-y-3 pt-4">
                {features.map((feature) => (
                  <div
                    key={feature.title}
                    className="feature-item flex items-start gap-3 p-3 rounded-lg hover:bg-card/50 transition-all duration-300 hover:scale-[1.02] hover:shadow-lg cursor-pointer"
                    style={{ opacity: 0 }}
                  >
                    <div className="w-10 h-10 rounded-lg bg-gradient-primary flex items-center justify-center flex-shrink-0">
                      <feature.icon className="w-5 h-5 text-primary-foreground" />
                    </div>
                    <div>
                      <h3 className="font-semibold mb-1">{feature.title}</h3>
                      <p className="text-sm text-muted-foreground">{feature.description}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Right Side - Login Card */}
            <div ref={loginCardRef} className="flex justify-center lg:justify-end" style={{ opacity: 0 }}>
              <div className="relative w-full max-w-md">
                <div className="p-8 rounded-2xl border border-border bg-card/80 backdrop-blur-xl shadow-2xl">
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
                    <h2 className="text-2xl font-bold mb-2">Get Started</h2>
                    <p className="text-muted-foreground">
                      Sign in to access your Monte Carlo simulation workspace
                    </p>
                  </div>

                  {/* Benefits */}
                  <div className="space-y-3 mb-6">
                    {[
                      'Execute code with multiple workers',
                      'Real-time visualization & results',
                      'Professional Monaco editor',
                      'Live WebSocket streaming'
                    ].map((benefit, index) => (
                      <div key={index} className="flex items-center gap-2 text-sm">
                        <CheckCircle2 className="w-4 h-4 text-primary flex-shrink-0" />
                        <span className="text-muted-foreground">{benefit}</span>
                      </div>
                    ))}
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
          </div>
        </div>
      </section>
    </div>
  );
};

export default Landing;
