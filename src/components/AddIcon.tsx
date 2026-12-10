import React from 'react';
import { Plus } from 'lucide-react';

interface AddIconProps {
  className?: string;
}

export const AddIcon: React.FC<AddIconProps> = ({ className = 'w-4 h-4' }) => (
  <Plus className={`${className} stroke-[2.5] shrink-0`} aria-hidden="true" />
);
