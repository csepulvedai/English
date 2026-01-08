
import React from 'react';
import { Scenario } from '../types';

interface ScenarioCardProps {
  scenario: Scenario;
  onSelect: (scenario: Scenario) => void;
  isActive: boolean;
}

const ScenarioCard: React.FC<ScenarioCardProps> = ({ scenario, onSelect, isActive }) => {
  return (
    <button
      onClick={() => onSelect(scenario)}
      className={`flex flex-col items-start p-6 rounded-2xl border-2 transition-all duration-300 text-left w-full h-full ${
        isActive 
          ? 'border-indigo-600 bg-indigo-50 shadow-md ring-2 ring-indigo-200' 
          : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50'
      }`}
    >
      <span className="text-4xl mb-4" role="img" aria-label={scenario.title}>
        {scenario.icon}
      </span>
      <h3 className={`text-lg font-bold mb-2 ${isActive ? 'text-indigo-900' : 'text-slate-800'}`}>
        {scenario.title}
      </h3>
      <p className="text-sm text-slate-500 leading-relaxed">
        {scenario.description}
      </p>
    </button>
  );
};

export default ScenarioCard;
