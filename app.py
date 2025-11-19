import cv2
import mediapipe as mp
import time

mp_hands = mp.solutions.hands
mp_drawing = mp.solutions.drawing_utils
hands = mp_hands.Hands(max_num_hands=2,
                       min_detection_confidence=0.7,
                       min_tracking_confidence=0.7)

cap = cv2.VideoCapture(0)
cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)

# Variables for calculator logic
operations = ['+', '*', '-', '/']
selected_op = None
current_result = 0
last_result = 0
hold_start_time = None
answer_displayed = False

def count_fingers(hand_landmarks, hand_label):
    fingers = []
    tip_ids = [4, 8, 12, 16, 20]  # Thumb, Index, Middle, Ring, Pinky tips
    pip_ids = [2, 6, 10, 14, 18]  # Corresponding PIP joints

    # Thumb
    if hand_label == 'Right':
        if hand_landmarks.landmark[tip_ids[0]].x < hand_landmarks.landmark[tip_ids[0] - 1].x:
            fingers.append(1)
        else:
            fingers.append(0)
    else:  # Left
        if hand_landmarks.landmark[tip_ids[0]].x > hand_landmarks.landmark[tip_ids[0] - 1].x:
            fingers.append(1)
        else:
            fingers.append(0)

    # Other fingers
    for i in range(1, 5):
        if hand_landmarks.landmark[tip_ids[i]].y < hand_landmarks.landmark[pip_ids[i]].y:
            fingers.append(1)
        else:
            fingers.append(0)

    return sum(fingers)

def is_one_finger_up(hand_landmarks):
    # Check if exactly one finger is up (open) and others closed
    fingers_up = 0
    tip_ids = [4, 8, 12, 16, 20]  # Thumb, Index, Middle, Ring, Pinky tips
    pip_ids = [2, 6, 10, 14, 18]  # Corresponding PIP joints

    # Thumb
    if hand_landmarks.landmark[tip_ids[0]].x < hand_landmarks.landmark[tip_ids[0] - 1].x:  # Assuming right hand
        fingers_up += 1
    # Other fingers
    for i in range(1, 5):
        if hand_landmarks.landmark[tip_ids[i]].y < hand_landmarks.landmark[pip_ids[i]].y:
            fingers_up += 1

    return fingers_up == 1

while True:
    ret, frame = cap.read()
    if not ret:
        break
    frame = cv2.flip(frame, 1)
    rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
    results = hands.process(rgb)

    left_fingers = 0
    right_fingers = 0
    selection_mode = False

    if results.multi_hand_landmarks:
        for hand_landmarks, handedness in zip(results.multi_hand_landmarks, results.multi_handedness):
            hand_label = handedness.classification[0].label
            finger_count = count_fingers(hand_landmarks, hand_label)

            # Check for selection gesture (one hand with one finger up)
            if len(results.multi_hand_landmarks) == 1 and is_one_finger_up(hand_landmarks):
                selection_mode = True
                h, w, _ = frame.shape
                wrist_x = int(hand_landmarks.landmark[0].x * w)
                wrist_y = int(hand_landmarks.landmark[0].y * h)
                # Check if wrist is near menu buttons
                button_height = 60
                for i, op in enumerate(operations):
                    button_y_start = 200 + i * (button_height + 10)  # Lower position
                    button_y_end = button_y_start + button_height
                    if w - 150 < wrist_x < w - 50 and button_y_start < wrist_y < button_y_end:
                        selected_op = op
                        break
            else:
                if hand_label == 'Left':
                    left_fingers = finger_count
                else:
                    right_fingers = finger_count

            # Draw hand landmarks
            mp_drawing.draw_landmarks(frame, hand_landmarks, mp_hands.HAND_CONNECTIONS,
                                      mp_drawing.DrawingSpec(color=(0, 255, 0), thickness=2, circle_radius=4),
                                      mp_drawing.DrawingSpec(color=(0, 0, 255), thickness=2))

            # Display finger count on hand
            h, w, _ = frame.shape
            cx, cy = int(hand_landmarks.landmark[0].x * w), int(hand_landmarks.landmark[0].y * h)
            cv2.putText(frame, f"{hand_label}: {finger_count}", (cx - 50, cy - 50),
                        cv2.FONT_HERSHEY_SIMPLEX, 1, (255, 255, 255), 2)

    # Calculate result based on selected operation
    if selected_op and not selection_mode:
        if selected_op == '+':
            current_result = left_fingers + right_fingers
        elif selected_op == '*':
            current_result = left_fingers * right_fingers
        elif selected_op == '-':
            current_result = left_fingers - right_fingers
        elif selected_op == '/':
            current_result = left_fingers / right_fingers if right_fingers != 0 else 0
    else:
        current_result = 0

    # Check if result changed
    if current_result != last_result:
        last_result = current_result
        hold_start_time = time.time()
        answer_displayed = False

    # Check hold time (reduced to 1 second for faster response)
    if hold_start_time and (time.time() - hold_start_time) >= 1:
        if not answer_displayed:
            answer_displayed = True

    # Draw menu on the right side (lower position)
    h, w, _ = frame.shape
    menu_x = w - 150
    button_height = 60
    for i, op in enumerate(operations):
        button_y = 200 + i * (button_height + 10)  # Lower position
        color = (0, 255, 0) if op == selected_op else (255, 255, 255)
        cv2.rectangle(frame, (menu_x, button_y), (w - 50, button_y + button_height), color, 2)
        cv2.putText(frame, op, (menu_x + 20, button_y + 40),
                    cv2.FONT_HERSHEY_SIMPLEX, 1.5, color, 2)

    # Premium UI: Semi-transparent overlay
    overlay = frame.copy()
    cv2.rectangle(overlay, (0, 0), (w, 80), (0, 0, 0), -1)
    cv2.addWeighted(overlay, 0.7, frame, 0.3, 0, frame)

    # Display result in a single box (faster, no duplicate)
    cv2.rectangle(frame, (30, 20), (500, 70), (255, 255, 255), 2)
    op_text = f" ({selected_op})" if selected_op else ""
    result_text = f"Answer{op_text}: {current_result}" if answer_displayed else f"Result{op_text}: {current_result}"
    cv2.putText(frame, result_text, (50, 55),
                cv2.FONT_HERSHEY_SIMPLEX, 1.2, (0, 128, 255), 2)

    # Instructions with better styling
    if selection_mode:
        cv2.putText(frame, "Selection Mode: Point with 1 finger to select operation", (50, h - 50),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2)
    else:
        cv2.putText(frame, "Hold fingers for 1 second to calculate", (50, h - 50),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2)

    cv2.imshow("Hand Gesture Calculator", frame)
    if cv2.waitKey(1) == ord('q'):
        break

cap.release()
cv2.destroyAllWindows()
