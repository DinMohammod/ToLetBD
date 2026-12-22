import { createContext, useContext } from 'react';

export const ToastContext = createContext({ toast: () => {} });

/** toast('Saved') or toast('Could not save', { variant: 'error' }). */
export const useToast = () => useContext(ToastContext).toast;
