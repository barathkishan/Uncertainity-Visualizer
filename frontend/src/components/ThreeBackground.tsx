import { useEffect, useRef } from 'react';
import * as THREE from 'three';

const ThreeBackground = () => {
    const containerRef = useRef<HTMLDivElement>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const particlesRef = useRef<THREE.Points | null>(null);
    const mouseRef = useRef({ x: 0, y: 0 });

    useEffect(() => {
        if (!containerRef.current) return;

        // Setup scene
        const scene = new THREE.Scene();
        sceneRef.current = scene;

        // Setup camera
        const camera = new THREE.PerspectiveCamera(
            75,
            window.innerWidth / window.innerHeight,
            0.1,
            1000
        );
        camera.position.z = 5;
        cameraRef.current = camera;

        // Setup renderer
        const renderer = new THREE.WebGLRenderer({
            alpha: true,
            antialias: true
        });
        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        containerRef.current.appendChild(renderer.domElement);
        rendererRef.current = renderer;

        // Add ambient light for depth
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
        scene.add(ambientLight);

        // Create particles
        const particleCount = 2000;
        const positions = new Float32Array(particleCount * 3);
        const colors = new Float32Array(particleCount * 3);
        const sizes = new Float32Array(particleCount);

        // Enhanced color gradient (blue to cyan with some purple)
        const color1 = new THREE.Color(0x4299E1); // primary blue
        const color2 = new THREE.Color(0x0EA5E9); // accent cyan
        const color3 = new THREE.Color(0x9333EA); // purple accent

        for (let i = 0; i < particleCount; i++) {
            // Position with more spread
            positions[i * 3] = (Math.random() - 0.5) * 15;
            positions[i * 3 + 1] = (Math.random() - 0.5) * 15;
            positions[i * 3 + 2] = (Math.random() - 0.5) * 15;

            // Color with three-way gradient
            const mixRatio = Math.random();
            let mixedColor;
            if (mixRatio < 0.33) {
                mixedColor = color1.clone().lerp(color2, mixRatio * 3);
            } else if (mixRatio < 0.66) {
                mixedColor = color2.clone().lerp(color3, (mixRatio - 0.33) * 3);
            } else {
                mixedColor = color3.clone().lerp(color1, (mixRatio - 0.66) * 3);
            }
            colors[i * 3] = mixedColor.r;
            colors[i * 3 + 1] = mixedColor.g;
            colors[i * 3 + 2] = mixedColor.b;

            // Varying sizes for depth effect
            sizes[i] = Math.random() * 0.1 + 0.03;
        }

        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));

        const material = new THREE.PointsMaterial({
            size: 0.08,
            vertexColors: true,
            transparent: true,
            opacity: 0.7,
            blending: THREE.AdditiveBlending,
            sizeAttenuation: true,
        });

        const particles = new THREE.Points(geometry, material);
        scene.add(particles);
        particlesRef.current = particles;

        // Mouse move handler
        const handleMouseMove = (event: MouseEvent) => {
            mouseRef.current.x = (event.clientX / window.innerWidth) * 2 - 1;
            mouseRef.current.y = -(event.clientY / window.innerHeight) * 2 + 1;
        };

        window.addEventListener('mousemove', handleMouseMove);

        // Animation
        let animationFrameId: number;
        let time = 0;

        const animate = () => {
            animationFrameId = requestAnimationFrame(animate);
            time += 0.001;

            if (particlesRef.current) {
                // Base rotation
                particlesRef.current.rotation.x += 0.0003;
                particlesRef.current.rotation.y += 0.0005;

                // Mouse interaction - subtle camera movement
                camera.position.x += (mouseRef.current.x * 0.5 - camera.position.x) * 0.02;
                camera.position.y += (mouseRef.current.y * 0.5 - camera.position.y) * 0.02;
                camera.lookAt(scene.position);

                // Wave animation on particles
                const positions = particlesRef.current.geometry.attributes.position.array as Float32Array;
                const originalPositions = particlesRef.current.geometry.attributes.position.array as Float32Array;

                for (let i = 0; i < positions.length; i += 3) {
                    const x = originalPositions[i];
                    const y = originalPositions[i + 1];
                    const z = originalPositions[i + 2];

                    // Wave effect
                    positions[i + 1] = y + Math.sin(time + x * 0.5) * 0.05;
                    positions[i + 2] = z + Math.cos(time + y * 0.5) * 0.05;
                }

                particlesRef.current.geometry.attributes.position.needsUpdate = true;
            }

            renderer.render(scene, camera);
        };

        animate();

        // Handle resize
        const handleResize = () => {
            if (!cameraRef.current || !rendererRef.current) return;

            cameraRef.current.aspect = window.innerWidth / window.innerHeight;
            cameraRef.current.updateProjectionMatrix();
            rendererRef.current.setSize(window.innerWidth, window.innerHeight);
        };

        window.addEventListener('resize', handleResize);

        // Cleanup
        return () => {
            window.removeEventListener('resize', handleResize);
            window.removeEventListener('mousemove', handleMouseMove);
            cancelAnimationFrame(animationFrameId);

            if (containerRef.current && rendererRef.current) {
                containerRef.current.removeChild(rendererRef.current.domElement);
            }

            if (rendererRef.current) {
                rendererRef.current.dispose();
            }

            if (particlesRef.current) {
                particlesRef.current.geometry.dispose();
                (particlesRef.current.material as THREE.Material).dispose();
            }
        };
    }, []);

    return (
        <div
            ref={containerRef}
            className="fixed inset-0 -z-10 pointer-events-none"
            style={{ opacity: 0.3 }}
        />
    );
};

export default ThreeBackground;
