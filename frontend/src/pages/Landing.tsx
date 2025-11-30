import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import FloatingParticles from '@/components/FloatingParticles';
import { Code2, Zap, BarChart3, Cpu } from 'lucide-react';
import { animate, stagger } from 'animejs';

const Landing = () => {
  const heroRef = useRef<HTMLDivElement>(null);
  const featuresRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Hero animation
    if (heroRef.current) {
      animate(heroRef.current.querySelectorAll('.animate-in'), {
        translateY: [50, 0],
        opacity: [0, 1],
        delay: stagger(150),
        duration: 1000,
        ease: 'outExpo'
      });
    }

    // Features animation
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          animate(entry.target.querySelectorAll('.feature-card'), {
            translateY: [30, 0],
            opacity: [0, 1],
            delay: stagger(100),
            duration: 800,
            ease: 'outExpo'
          });
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.2 });

    if (featuresRef.current) {
      observer.observe(featuresRef.current);
    }

    return () => observer.disconnect();
  }, []);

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
      <FloatingParticles />
      
      {/* Hero Section */}
      <section className="relative z-10 pt-32 pb-20 px-4">
        <div ref={heroRef} className="container mx-auto text-center max-w-4xl">
          <div className="animate-in" style={{ opacity: 0 }}>
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-border bg-card/50 backdrop-blur-sm mb-8">
              <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
              <span className="text-sm text-muted-foreground">Real-time Code Execution Platform</span>
            </div>
          </div>
          
          <h1 className="animate-in text-5xl md:text-7xl font-bold mb-6 leading-tight" style={{ opacity: 0 }}>
            Execute Code with
            <span className="text-gradient block">Antigravity Speed</span>
          </h1>
          
          <p className="animate-in text-xl text-muted-foreground mb-10 max-w-2xl mx-auto" style={{ opacity: 0 }}>
            Write, execute, and visualize your code in real-time. 
            Powered by multi-worker architecture and live WebSocket streaming.
          </p>
          
          <div className="animate-in flex flex-col sm:flex-row gap-4 justify-center" style={{ opacity: 0 }}>
            <Link to="/auth">
              <Button variant="glow" size="xl">
                Get Started
                <Zap className="w-5 h-5" />
              </Button>
            </Link>
            <Link to="/auth">
              <Button variant="outline" size="xl">
                View Demo
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section ref={featuresRef} className="relative z-10 py-20 px-4">
        <div className="container mx-auto max-w-6xl">
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
            {features.map((feature) => (
              <div
                key={feature.title}
                className="feature-card p-6 rounded-xl border border-border bg-gradient-card backdrop-blur-sm hover:border-primary/50 transition-all duration-300 hover:-translate-y-2 group"
                style={{ opacity: 0 }}
              >
                <div className="w-12 h-12 rounded-lg bg-gradient-primary flex items-center justify-center mb-4 group-hover:glow-primary transition-shadow duration-300">
                  <feature.icon className="w-6 h-6 text-primary-foreground" />
                </div>
                <h3 className="text-lg font-semibold mb-2">{feature.title}</h3>
                <p className="text-muted-foreground text-sm">{feature.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="relative z-10 py-20 px-4">
        <div className="container mx-auto max-w-4xl">
          <div className="p-8 md:p-12 rounded-2xl border border-border bg-gradient-card backdrop-blur-sm text-center">
            <h2 className="text-3xl md:text-4xl font-bold mb-4">
              Ready to <span className="text-gradient">Launch</span>?
            </h2>
            <p className="text-muted-foreground mb-8 max-w-xl mx-auto">
              Sign in with Google and start executing code in seconds.
            </p>
            <Link to="/auth">
              <Button variant="glow" size="lg">
                Sign in with Google
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};

export default Landing;
