
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { GoogleGenAI, Modality, LiveServerMessage } from '@google/genai';
import { SCENARIOS } from './constants';
import { Scenario, TranscriptionItem } from './types';
import ScenarioCard from './components/ScenarioCard';
import AudioVisualizer from './components/AudioVisualizer';
import { encode, decode, decodeAudioData } from './services/audioHelpers';
import { Mic, MicOff, GraduationCap, MessageSquare, History, Sparkles, LogOut } from 'lucide-react';

const App: React.FC = () => {
  const [selectedScenario, setSelectedScenario] = useState<Scenario | null>(null);
  const [isSessionActive, setIsSessionActive] = useState(false);
  const [transcriptions, setTranscriptions] = useState<TranscriptionItem[]>([]);
  const [isConnecting, setIsConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Audio Contexts and Refs
  const audioContextInRef = useRef<AudioContext | null>(null);
  const audioContextOutRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef(0);
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const activeSessionRef = useRef<any>(null);
  const transcriptionBufferUserRef = useRef('');
  const transcriptionBufferModelRef = useRef('');

  // Handle incoming messages from Gemini Live
  const handleMessage = useCallback(async (message: LiveServerMessage) => {
    // 1. Handle Audio output
    const base64Audio = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
    if (base64Audio && audioContextOutRef.current) {
      const ctx = audioContextOutRef.current;
      nextStartTimeRef.current = Math.max(nextStartTimeRef.current, ctx.currentTime);
      
      const audioBuffer = await decodeAudioData(decode(base64Audio), ctx, 24000, 1);
      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(ctx.destination);
      
      source.addEventListener('ended', () => {
        sourcesRef.current.delete(source);
      });

      source.start(nextStartTimeRef.current);
      nextStartTimeRef.current += audioBuffer.duration;
      sourcesRef.current.add(source);
    }

    // 2. Handle Transcription
    if (message.serverContent?.inputTranscription) {
      transcriptionBufferUserRef.current += message.serverContent.inputTranscription.text;
    }
    if (message.serverContent?.outputTranscription) {
      transcriptionBufferModelRef.current += message.serverContent.outputTranscription.text;
    }

    // 3. Handle Turn Complete
    if (message.serverContent?.turnComplete) {
      const userText = transcriptionBufferUserRef.current.trim();
      const modelText = transcriptionBufferModelRef.current.trim();

      if (userText) {
        setTranscriptions(prev => [...prev, { role: 'user', text: userText, timestamp: Date.now() }]);
      }
      if (modelText) {
        setTranscriptions(prev => [...prev, { role: 'model', text: modelText, timestamp: Date.now() }]);
      }

      transcriptionBufferUserRef.current = '';
      transcriptionBufferModelRef.current = '';
    }

    // 4. Handle Interruption
    if (message.serverContent?.interrupted) {
      sourcesRef.current.forEach(source => source.stop());
      sourcesRef.current.clear();
      nextStartTimeRef.current = 0;
    }
  }, []);

  const startSession = async () => {
    if (!selectedScenario) return;
    setIsConnecting(true);
    setError(null);

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      
      // Setup Audio Contexts
      audioContextInRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      audioContextOutRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      const sessionPromise = ai.live.connect({
        model: 'gemini-2.5-flash-native-audio-preview-12-2025',
        callbacks: {
          onopen: () => {
            setIsConnecting(false);
            setIsSessionActive(true);
            
            // Microphone streaming
            const source = audioContextInRef.current!.createMediaStreamSource(stream);
            const scriptProcessor = audioContextInRef.current!.createScriptProcessor(4096, 1, 1);
            
            scriptProcessor.onaudioprocess = (e) => {
              const inputData = e.inputBuffer.getChannelData(0);
              const int16 = new Int16Array(inputData.length);
              for (let i = 0; i < inputData.length; i++) {
                int16[i] = inputData[i] * 32768;
              }
              const pcmBlob = {
                data: encode(new Uint8Array(int16.buffer)),
                mimeType: 'audio/pcm;rate=16000',
              };
              
              sessionPromise.then((session) => {
                session.sendRealtimeInput({ media: pcmBlob });
              });
            };

            source.connect(scriptProcessor);
            scriptProcessor.connect(audioContextInRef.current!.destination);
          },
          onmessage: handleMessage,
          onerror: (e) => {
            console.error('Gemini Live Error:', e);
            setError("Connection error. Please try again.");
            stopSession();
          },
          onclose: () => {
            setIsSessionActive(false);
          }
        },
        config: {
          responseModalities: [Modality.AUDIO],
          systemInstruction: selectedScenario.systemInstruction,
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } }
          },
          outputAudioTranscription: {},
          inputAudioTranscription: {},
        }
      });

      activeSessionRef.current = await sessionPromise;

    } catch (err) {
      console.error('Failed to start session:', err);
      setError("Permission denied or microphone unavailable.");
      setIsConnecting(false);
    }
  };

  const stopSession = () => {
    if (activeSessionRef.current) {
      activeSessionRef.current.close();
      activeSessionRef.current = null;
    }
    
    audioContextInRef.current?.close();
    audioContextOutRef.current?.close();
    
    setIsSessionActive(false);
    setIsConnecting(false);
    nextStartTimeRef.current = 0;
  };

  const clearHistory = () => {
    setTranscriptions([]);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="bg-indigo-600 p-2 rounded-lg">
              <GraduationCap className="text-white w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold bg-gradient-to-r from-indigo-600 to-violet-600 bg-clip-text text-transparent">
              EduSpeak AI
            </h1>
          </div>
          <div className="flex items-center gap-4">
            <span className="hidden sm:inline-block text-xs font-medium text-slate-500 uppercase tracking-wider">
              Academic English Practice
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 flex flex-col gap-8">
        {!isSessionActive ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 h-full">
            {/* Left: Scenarios */}
            <div className="lg:col-span-2 space-y-6">
              <div className="space-y-2">
                <h2 className="text-2xl font-bold text-slate-800">Choose your context</h2>
                <p className="text-slate-500">Select an academic scenario to begin your immersive practice session.</p>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {SCENARIOS.map(s => (
                  <ScenarioCard 
                    key={s.id} 
                    scenario={s} 
                    isActive={selectedScenario?.id === s.id}
                    onSelect={setSelectedScenario}
                  />
                ))}
              </div>

              {error && (
                <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                  {error}
                </div>
              )}
            </div>

            {/* Right: Get Started */}
            <div className="lg:col-span-1">
              <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm sticky top-24">
                <h3 className="text-lg font-bold mb-4">Ready to Speak?</h3>
                {selectedScenario ? (
                  <div className="space-y-6">
                    <div className="p-4 bg-indigo-50 rounded-xl">
                      <p className="text-sm font-medium text-indigo-700 mb-1">Active Selection:</p>
                      <p className="text-indigo-900 font-bold">{selectedScenario.title}</p>
                    </div>
                    <button
                      onClick={startSession}
                      disabled={isConnecting}
                      className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-4 rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      {isConnecting ? (
                        <>
                          <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          <span>Connecting...</span>
                        </>
                      ) : (
                        <>
                          <Mic className="w-5 h-5" />
                          <span>Start Voice Chat</span>
                        </>
                      )}
                    </button>
                    <p className="text-xs text-center text-slate-400">
                      You'll be speaking with Gemini 2.5 Live. Ensure your microphone is accessible.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-12 text-slate-400">
                    <Sparkles className="w-12 h-12 mb-4 opacity-20" />
                    <p className="text-sm text-center">Select a scenario from the left to unlock the lab.</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col gap-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {/* Active Session Header */}
            <div className="flex items-center justify-between bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-indigo-100 rounded-full flex items-center justify-center text-2xl">
                  {selectedScenario?.icon}
                </div>
                <div>
                  <h2 className="font-bold text-slate-800">{selectedScenario?.title}</h2>
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                    <span className="text-xs text-green-600 font-medium">Session Live</span>
                  </div>
                </div>
              </div>
              <button 
                onClick={stopSession}
                className="flex items-center gap-2 bg-slate-100 hover:bg-red-50 hover:text-red-600 px-4 py-2 rounded-xl transition-all font-medium text-slate-600"
              >
                <LogOut className="w-4 h-4" />
                <span>End Session</span>
              </button>
            </div>

            {/* Middle: Voice Activity & Visuals */}
            <div className="flex-1 flex flex-col lg:flex-row gap-6 min-h-0">
              {/* Interaction Panel */}
              <div className="lg:w-2/3 flex flex-col gap-4">
                <div className="flex-1 bg-white rounded-3xl border border-slate-200 shadow-sm relative overflow-hidden flex flex-col items-center justify-center p-12">
                   <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(79,70,229,0.05),transparent)] pointer-events-none" />
                   
                   <div className="relative z-10 flex flex-col items-center">
                      <div className="w-48 h-48 bg-indigo-600 rounded-full flex items-center justify-center shadow-2xl animate-pulse ring-8 ring-indigo-50 mb-8">
                         <Mic className="text-white w-20 h-20" />
                      </div>
                      
                      <div className="text-center space-y-2">
                        <p className="text-lg font-bold text-slate-800 italic">"Go ahead, I'm listening..."</p>
                        <AudioVisualizer isActive={true} color="bg-indigo-500" />
                      </div>
                   </div>
                </div>
              </div>

              {/* Transcription/History Panel */}
              <div className="lg:w-1/3 flex flex-col gap-4 min-h-0">
                <div className="flex items-center justify-between px-2">
                  <div className="flex items-center gap-2 text-slate-500">
                    <MessageSquare className="w-4 h-4" />
                    <h3 className="text-sm font-bold uppercase tracking-widest">Transcript</h3>
                  </div>
                  <button onClick={clearHistory} className="text-xs text-indigo-600 font-bold hover:underline">
                    Clear
                  </button>
                </div>
                <div className="flex-1 bg-white rounded-2xl border border-slate-200 overflow-y-auto p-4 space-y-4 shadow-sm custom-scrollbar">
                  {transcriptions.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-slate-300 text-sm italic py-12">
                      <History className="w-8 h-8 mb-2 opacity-20" />
                      <span>The conversation history will appear here...</span>
                    </div>
                  ) : (
                    transcriptions.map((t, idx) => (
                      <div 
                        key={idx} 
                        className={`flex flex-col gap-1 ${t.role === 'user' ? 'items-end' : 'items-start'}`}
                      >
                        <span className="text-[10px] uppercase font-bold text-slate-400 tracking-tighter">
                          {t.role === 'user' ? 'You' : 'Gemini'}
                        </span>
                        <div 
                          className={`max-w-[90%] p-3 rounded-2xl text-sm ${
                            t.role === 'user' 
                              ? 'bg-indigo-600 text-white rounded-tr-none shadow-md' 
                              : 'bg-slate-100 text-slate-800 rounded-tl-none'
                          }`}
                        >
                          {t.text}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 py-4 mt-auto">
        <div className="max-w-7xl mx-auto px-4 text-center">
          <p className="text-xs text-slate-400">
            &copy; {new Date().getFullYear()} EduSpeak AI Lab. Focused English immersion for university students. 
            Powered by Gemini 2.5 Flash Native Audio.
          </p>
        </div>
      </footer>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 6px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: #e2e8f0;
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: #cbd5e1;
        }
      `}</style>
    </div>
  );
};

export default App;
