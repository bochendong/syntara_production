import { Check, ChevronDown } from 'lucide-react';
import { Select } from 'radix-ui';
import './answer-select.css';

type Props = {
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  placeholder: string;
  disabled?: boolean;
  onChange: (value: string) => void;
};

export function AnswerSelect({ label, value, options, placeholder, disabled, onChange }: Props) {
  // A draft saved before the cell acquired options is still a valid draft.
  const items =
    value && !options.some((option) => option.value === value)
      ? [{ value, label: value }, ...options]
      : options;
  return (
    <Select.Root value={value} onValueChange={onChange} disabled={disabled}>
      <Select.Trigger aria-label={label} className="practice-answer-select">
        <Select.Value placeholder={placeholder} />
        <Select.Icon asChild>
          <ChevronDown size={15} aria-hidden="true" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content
          className="practice-answer-menu"
          position="popper"
          align="start"
          sideOffset={5}
          collisionPadding={10}
        >
          <Select.Viewport className="practice-answer-options">
            {items.map((option) => (
              <Select.Item
                key={option.value}
                value={option.value}
                className="pp-classroom-option practice-answer-option"
              >
                <Select.ItemText>{option.label}</Select.ItemText>
                <Select.ItemIndicator>
                  <Check size={15} aria-hidden="true" />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
