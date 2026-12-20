import React, { useState, useEffect, useRef, useCallback } from "react";
import { GameMode, Sentence } from "../types";
import { Check, X, ArrowRight, Volume2 } from "lucide-react";
import GameHeader from "./shared/GameHeader";
import CompletionScreen, { IncorrectItem } from "./shared/CompletionScreen";
import LoadingLottie from "./shared/LoadingLottie";
import { useKeyboardNavigation } from "../hooks/useKeyboardNavigation";
import { getSelectableWords, stripPunctuation } from "../utils/dataUtils";

interface FillBlankModeProps {
  data: Sentence[];
  levelName: string;
  onExit: () => void;
  onNextGame: () => void;
  onAnotherLevel?: () => void;
  onSelectMode?: (mode: GameMode) => void;
}

interface QuestionState {
  parts: string[];
  hiddenWordIndex: number;
  hiddenWord: string;
  userAnswer: string;
  isCorrect: boolean | null;
  isSubmitted: boolean;
}

let currentUtterance: SpeechSynthesisUtterance | null = null;

function speakAnswer(word: string): SpeechSynthesis | undefined {
  const hasWindow = typeof window !== "undefined";
  const hasSpeechSynthesis = hasWindow && "speechSynthesis" in window;
  const hasUtterance = typeof SpeechSynthesisUtterance !== "undefined";
  if (!hasSpeechSynthesis || !hasUtterance) {
    console.log("[VocabularyMode] Speech synthesis unavailable", {
      hasWindow,
      hasSpeechSynthesis,
      hasUtterance,
    });
    return;
  }

  const speech = window.speechSynthesis;
  console.log("[VocabularyMode] Speaking answer", {
    word,
    speaking: speech.speaking,
    pending: speech.pending,
    voices: speech.getVoices().map(({ name, lang }) => ({ name, lang })),
  });

  // Clear a stuck queue; Chrome drops speak() called in the same tick as cancel(), so speak after a short delay.
  speech.cancel();
  const utterance = new SpeechSynthesisUtterance(word);
  utterance.lang = "en-US";
  const english = speech
    .getVoices()
    .filter((v) => v.lang.replace("_", "-").startsWith("en"));
  // Remote "Google" voices need the network and can hang, leaving speaking/pending stuck at true.
  const voice =
    english.find(
      (v) => v.localService && v.lang.replace("_", "-") === "en-US",
    ) ??
    english.find((v) => v.localService) ??
    english[0];
  if (voice) utterance.voice = voice;
  // Keep a reference so Chrome doesn't garbage-collect the utterance before it plays.
  currentUtterance = utterance;
  utterance.onstart = () =>
    console.log("[VocabularyMode] Speech started", {
      word,
      voice: utterance.voice?.name,
    });
  utterance.onend = () => console.log("[VocabularyMode] Speech ended", word);
  utterance.onerror = (event) =>
    console.log("[VocabularyMode] Speech error", { word, error: event.error });
  setTimeout(() => {
    if (currentUtterance !== utterance) return;
    speech.resume();
    speech.speak(utterance);
    console.log("[VocabularyMode] Queued", {
      word,
      voice: voice?.name,
      local: voice?.localService,
    });
  }, 100);
  return speech;
}

const FillBlankMode: React.FC<FillBlankModeProps> = ({
  data,
  levelName,
  onExit,
  onNextGame,
  onAnotherLevel,
  onSelectMode,
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [gameState, setGameState] = useState<QuestionState | null>(null);
  const [score, setScore] = useState(0);
  const [incorrectItems, setIncorrectItems] = useState<IncorrectItem[]>([]);
  const [isFinished, setIsFinished] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const prepareQuestion = (sentence: Sentence): QuestionState => {
    const words = sentence.english.split(" ");
    const candidates = getSelectableWords(sentence.english);
    const target =
      candidates.length > 0
        ? candidates[Math.floor(Math.random() * candidates.length)]
        : { word: words[0], index: 0 };
    const cleanTargetWord = stripPunctuation(target.word);

    return {
      parts: words,
      hiddenWordIndex: target.index,
      hiddenWord: cleanTargetWord,
      userAnswer: "",
      isCorrect: null,
      isSubmitted: false,
    };
  };

  useEffect(() => {
    if (currentIndex < data.length) {
      setGameState(prepareQuestion(data[currentIndex]));
      setTimeout(() => inputRef.current?.focus(), 100);
    } else {
      setIsFinished(true);
    }

    return () => {
      currentUtterance = null;
      window.speechSynthesis?.cancel();
    };
  }, [currentIndex, data]);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!gameState || gameState.isSubmitted) return;
    const isCorrect =
      gameState.userAnswer.toLowerCase().trim() ===
      gameState.hiddenWord.toLowerCase();
    setGameState((prev) =>
      prev ? { ...prev, isCorrect, isSubmitted: true } : null,
    );
    if (isCorrect) {
      setScore((s) => s + 1);
    } else {
      setIncorrectItems((prev) => [
        ...prev,
        {
          prompt: data[currentIndex]?.translation || "",
          correctAnswer: gameState.hiddenWord,
        },
      ]);
    }
  };

  const handleNext = useCallback(() => {
    setCurrentIndex((prev) => prev + 1);
  }, []);

  const handleRestart = () => {
    setScore(0);
    setIncorrectItems([]);
    setCurrentIndex(0);
    setIsFinished(false);
  };

  // Keyboard navigation for 'Next'
  useKeyboardNavigation({
    onNext: handleNext,
    disabled: !gameState?.isSubmitted,
    isFinished,
    onNextGame,
  });

  if (isFinished) {
    return (
      <CompletionScreen
        totalQuestions={data.length}
        score={score}
        onRestart={handleRestart}
        onExit={onExit}
        onNextGame={onNextGame}
        onAnotherLevel={onAnotherLevel}
        mode="quiz"
        incorrectItems={incorrectItems}
        onSelectMode={onSelectMode}
      />
    );
  }

  if (!gameState) return <LoadingLottie />;

  return (
    <div className="flex-1 flex flex-col bg-black min-h-dvh">
      <GameHeader onExit={onExit} levelName={levelName} modeName="" />

      <div className="max-w-md mx-auto w-full px-6 pb-6 flex-1 flex flex-col">
        {/* Progress */}
        <div className="flex items-center justify-between mb-8">
          <span className="font-bold text-zinc-500 text-xs tracking-widest uppercase">
            Question {currentIndex + 1}/{data.length}
          </span>
          <div className="bg-zinc-900 border border-zinc-800 text-zinc-300 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider">
            Score: {score}
          </div>
        </div>
      </div>

      {/* Question Card */}
      <div className="p-8 mb-6 flex-1">
        <div className="flex items-center gap-2 justify-center mb-6">
          <div className="text-lime-100 px-2 py-1 text-center border border-lime-100 rounded-lg text-2xl">
            {data[currentIndex]?.translation || ""}
          </div>
          <button
            type="button"
            onClick={() => speakAnswer(gameState.hiddenWord)}
            aria-label="Listen to answer"
            className="flex items-center gap-1 rounded-lg border border-lime-100 px-2 py-1 text-2xl text-lime-100 hover:bg-lime-500"
          >
            <Volume2 size={32} />
          </button>
        </div>
        <div className="bg-gray-600/20 border border-gray-900 rounded-[2rem] flex flex-col justify-between items-center">
          <div className=" text-3xl sm:text-8xl font-bold text-white leading-relaxed flex flex-wrap gap-x-12 gap-y-4 justify-center items-center text-center">
            {gameState.parts.map((word, idx) => {
              if (idx === gameState.hiddenWordIndex) {
                const punctuation = word.replace(/[a-zA-Z]/g, "");
                return (
                  <div key={idx} className="flex items-baseline">
                    <div className="relative mx-1">
                      <form onSubmit={handleSubmit}>
                        <input
                          ref={inputRef}
                          type="text"
                          value={gameState.userAnswer}
                          onChange={(e) =>
                            !gameState.isSubmitted &&
                            setGameState({
                              ...gameState,
                              userAnswer: e.target.value,
                            })
                          }
                          disabled={gameState.isSubmitted}
                          style={{
                            width: `${Math.max(10, gameState.hiddenWord.length - 2)}ch`,
                          }}
                          className={`
                            text-center border-b-2 border-lime-400 bg-transparent px-2 py-1 outline-none transition-all font-sans font-bold placeholder-lime-300
                            ${
                              gameState.isSubmitted
                                ? gameState.isCorrect
                                  ? "border-green-300 text-lime-100"
                                  : "border-rose-500 text-rose-500"
                                : "border-lime-600 text-white focus:border-lime-200"
                            }
                        `}
                          autoComplete="off"
                          /* placeholder={data[currentIndex]?.translation || ''} */
                        />
                      </form>
                    </div>

                    <span>{punctuation}</span>
                  </div>
                );
              }
              return (
                <span key={idx} className="text-zinc-200">
                  {word}
                </span>
              );
            })}
          </div>

          {/* Feedback */}

          <div
            className={`mt-6 flex items-center gap-2 ${gameState.isCorrect ? "text-white" : "text-white"} text-xl font-bold animate-in fade-in`}
          >
            {gameState.isSubmitted ? (
              <>
                {gameState.isCorrect ? <Check size={20} /> : <X size={20} />}
                <span>
                  {gameState.isCorrect
                    ? "Correct!"
                    : `Answer: ${gameState.hiddenWord}`}
                </span>
              </>
            ) : (
              <> </>
            )}
          </div>
        </div>
      </div>

      {/* Action Button */}
      <div className="mt-auto">
        {!gameState.isSubmitted ? (
          <button
            onClick={() => handleSubmit()}
            disabled={!gameState.userAnswer}
            className="w-full py-4 bg-lime-800 disabled:bg-zinc-800 disabled:text-zinc-600 hover:bg-lime-600 text-white rounded-2xl font-bold tracking-wider uppercase transition-all"
          >
            Check Answer
          </button>
        ) : (
          <button
            onClick={handleNext}
            className="w-full py-4 bg-white text-black hover:bg-zinc-200 rounded-2xl font-bold tracking-wider uppercase transition-all flex items-center justify-center gap-2"
            title="Next (Right Arrow)"
          >
            Next <ArrowRight size={20} />
          </button>
        )}
      </div>
    </div>
  );
};

export default FillBlankMode;
