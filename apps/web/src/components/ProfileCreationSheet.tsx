import { useCallback, useRef } from 'react';
import type { AuthUser } from '../api';
import { ProfileView } from '../views/ProfileView';
import { BottomSheet } from './BottomSheet';

interface Props {
  user: AuthUser;
  onClose: () => void;
  onProfileReady: (planId: string) => void;
  onChallengeSignup: () => void;
}

export function ProfileCreationSheet({ user, onClose, onProfileReady, onChallengeSignup }: Props) {
  const contentRef = useRef<HTMLDivElement>(null);
  const scrollToTop = useCallback(() => {
    contentRef.current?.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  return (
    <BottomSheet title="创建训练档案" closeLabel="关闭建档" onClose={onClose} desktopCentered>
      <div ref={contentRef} className="subtle-scroll min-h-0 overflow-y-auto overscroll-contain px-5 pt-4 sm:px-6">
        <ProfileView
          userId={user.user_id}
          onProfileReady={onProfileReady}
          onPanelChange={scrollToTop}
          onChallengeSignup={onChallengeSignup}
        />
      </div>
    </BottomSheet>
  );
}
