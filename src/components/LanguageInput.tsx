'use client';

import { ReactTransliterate } from 'better-react-transliterate';
import type { Language } from 'better-react-transliterate';

import { Input } from '~/components/ui/input';

interface TransliterateInputProps {
    languageCode: string;
    transliterationLang: Language | null;
    selectedLanguageLabel: string;
    value: string;
    onChange: (value: string) => void;
}

export function TransliterateInput({
    languageCode,
    transliterationLang,
    selectedLanguageLabel,
    value,
    onChange,
}: TransliterateInputProps) {
    return (
        <ReactTransliterate
            key={languageCode}
            lang={transliterationLang ?? undefined}
            enabled={Boolean(transliterationLang)}
            containerStyles={{ width: '100%' }}
            activeItemStyles={{
                backgroundColor: 'var(--muted)',
                border: '1px solid var(--border)',
                borderRadius: '10px',
                color: 'var(--foreground)',
            }}
            value={value}
            onChangeText={onChange}
            renderComponent={(props) => (
                <Input
                    {...(props as React.ComponentProps<typeof Input>)}
                    placeholder={`Write your ${selectedLanguageLabel} story prompt. Example: A sci-fi bedtime tale with three playful characters.`}
                    className="h-12 rounded-full border-2 bg-background/80 pl-5 pr-32 text-sm"
                />
            )}
        />
    );
}