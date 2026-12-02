/** Discussion questions for students, shown in the Listen tab and printed on the worked sheet. */
export const QUESTIONS: { title: string; items: string[] }[] = [
  {
    title: 'Your model',
    items: [
      'Which numbers in your project came from a datasheet, which did you choose, and which are assumptions (absorption, scattering, the precedence limit)? Pick one assumption: if it were 20 % wrong, how much would your answer change?',
      'The planner adds levels as energy, so two equal speakers give +3 dB. The listening demo adds the actual waves, so two speakers arriving at exactly the same moment give +6 dB. Which is closer to a real room, and why does the answer depend on frequency?',
      'Automatic delay measures how much louder the delay speaker is where it is aimed, not at the speaker itself. Why? What happens to a listener standing right underneath it?',
      'Our precedence allowance is a straight line up to a third of the echo window, then flat. Find Haas’s 1951 curve. Where does ours disagree with it, and does it matter for your room?',
    ],
  },
  {
    title: 'Your simulation',
    items: [
      'Before you move a delay speaker 5 m further from the stage, predict its new delay. (Sound travels about 1 m in 2.9 ms.) Were you right? If not, why not?',
      'Switch the programme between speech and sharp sounds. Why does the echo area grow at the sides of the room even where there is no delay speaker?',
      'Change the reflection order from 2 to 4. Does the total level change much? Where does the energy go when a reflection is not tracked?',
      'Find an echo area on the map. Can you fix it by moving or aiming speakers instead of changing a delay? Which fix is better for the audience?',
      'Set the temperature to 35 °C. How much do the delays change? Would you re-time the system on the day?',
    ],
  },
  {
    title: 'What you hear',
    items: [
      'Turn “Smooth reflections” off. Does the room sound like a room or like a row of echoes? Why does a perfect mirror-image model produce perfect copies, and what do real surfaces and audiences do instead?',
      'With clicks, at what gap do you start hearing two sounds? With speech? Is your answer the same as the person next to you?',
      'Stand at the back and mute the delay speaker. Is it quieter, less clear, or both? Which number on the screen explains what changed?',
      'The demo has no front/back or height cues on headphones, only left/right. Why could that make the precedence effect weaker here than in a real room?',
      'Does the sound seem to come from the stage where the map says “stage”? If your ears and the map disagree, which do you trust, and what could you measure in a real room to settle it?',
    ],
  },
]
