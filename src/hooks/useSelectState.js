import { useState } from 'react';

/** State bundle for impact-ui's controlled Select. Pass `[]` as `initial` for `isMulti`. */
export default function useSelectState(options, initial = options[0]) {
  const [isOpen, setIsOpen] = useState(false);
  const [currentOptions, setCurrentOptions] = useState(options);
  const [selectedOptions, setSelectedOptions] = useState(initial);
  const [isSelectAll, setIsSelectAll] = useState(false);
  return {
    isOpen,
    setIsOpen,
    initialOptions: options,
    currentOptions,
    setCurrentOptions,
    selectedOptions,
    setSelectedOptions,
    isSelectAll,
    setIsSelectAll,
    handleChange: (option) => {
      if (option) setSelectedOptions(option);
    },
  };
}
