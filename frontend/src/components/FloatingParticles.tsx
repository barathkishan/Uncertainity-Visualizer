import { useEffect, useRef } from 'react';
import { animate } from 'animejs';

const FloatingParticles = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const animationsRef = useRef<any[]>([]);

  useEffect(() => {
    if (!containerRef.current) return;

    const particles = containerRef.current.querySelectorAll('.particle');

    particles.forEach((particle, index) => {
      const anim = animate(particle, {
        translateY: [
          { to: -30, duration: 2000 + index * 200 },
          { to: 30, duration: 2000 + index * 200 },
          { to: 0, duration: 2000 + index * 200 }
        ],
        translateX: [
          { to: 15, duration: 3000 + index * 100 },
          { to: -15, duration: 3000 + index * 100 },
          { to: 0, duration: 3000 + index * 100 }
        ],
        opacity: [
          { to: 0.3, duration: 1500 },
          { to: 0.8, duration: 1500 },
          { to: 0.3, duration: 1500 }
        ],
        scale: [
          { to: 1.2, duration: 2000 },
          { to: 0.8, duration: 2000 },
          { to: 1, duration: 2000 }
        ],
        ease: 'inOutSine',
        loop: true,
        delay: index * 300
      });
      animationsRef.current.push(anim);
    });

    return () => {
      animationsRef.current.forEach(anim => anim.pause());
      animationsRef.current = [];
    };
  }, []);

  const particles = Array.from({ length: 20 }, (_, i) => ({
    id: i,
    size: Math.random() * 6 + 2,
    left: Math.random() * 100,
    top: Math.random() * 100,
    delay: i * 0.1,
    isPrimary: Math.random() > 0.5
  }));

  return (
    <div ref={containerRef} className="fixed inset-0 pointer-events-none overflow-hidden z-0">
      {particles.map((p) => (
        <div
          key={p.id}
          className={`particle absolute rounded-full ${
            p.isPrimary ? 'bg-primary/40' : 'bg-accent/40'
          }`}
          style={{
            width: p.size,
            height: p.size,
            left: `${p.left}%`,
            top: `${p.top}%`,
          }}
        />
      ))}
      
      {/* Larger glowing orbs */}
      <div className="absolute w-32 h-32 rounded-full bg-primary/10 blur-3xl top-1/4 left-1/4 pulse-glow" />
      <div className="absolute w-48 h-48 rounded-full bg-accent/10 blur-3xl bottom-1/4 right-1/4 pulse-glow" style={{ animationDelay: '1s' }} />
      <div className="absolute w-24 h-24 rounded-full bg-primary/15 blur-2xl top-3/4 left-3/4 pulse-glow" style={{ animationDelay: '0.5s' }} />
    </div>
  );
};

export default FloatingParticles;
