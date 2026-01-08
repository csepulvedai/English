
import React from 'react';

interface AudioVisualizerProps {
  isActive: boolean;
  color: string;
}

const AudioVisualizer: React.FC<AudioVisualizerProps> = ({ isActive, color }) => {
  return (
    <div className="flex items-center gap-1 h-12">
      {[...Array(12)].map((_, i) => (
        <div
          key={i}
          className={`w-1 rounded-full transition-all duration-150 ${color}`}
          style={{
            height: isActive ? `${Math.random() * 100}%` : '10%',
            opacity: isActive ? 0.6 + Math.random() * 0.4 : 0.3,
            transition: 'height 100ms ease-in-out'
          }}
        />
      ))}
    </div>
  );
};

export default AudioVisualizer;
