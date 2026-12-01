# Tier 5 My Jobs UI Layout Guide

## Visual Structure

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                          MY ASSIGNED JOBS (Header)                              │
│  Track and manage your job assignments with real-time step tracking             │
│                                                                    [↻ Refresh]   │
└─────────────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────────────┐
│ SELECT A JOB                                                                    │
│ [◄]  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐ [►]
│      │  JOB-001     │  │  JOB-002     │  │  JOB-003     │  │  JOB-004     │
│      │  [Completed] │  │ [In Progress]│  │  [Waiting]   │  │  [Waiting]   │
│      │ John Smith   │  │ Jane Doe     │  │ Bob Johnson  │  │ Alice Brown  │
│      │ MH-01-AB-123 │  │ GJ-02-CD-456 │  │ KA-03-EF-789 │  │ DL-04-GH-012 │
│      └──────────────┘  └──────────────┘  └──────────────┘  └──────────────┘
└─────────────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────────────┐
│  SERVICE STEPS TIMELINE      │  JOB INFORMATION CARDS                           │
│  ═════════════════════════   │  ════════════════════════                        │
│                              │                                                   │
│  Oil Change                  │  ┌─────────────────────────────────┐             │
│  [3 steps]                   │  │ Customer Information      [TOP]  │             │
│  ├─ ● Drain Oil              │  ├─────────────────────────────────┤             │
│  │  Assigned to You          │  │ Name: John Smith                │             │
│  │  Started: 10:30           │  │ Phone: +91 9876543210          │             │
│  │  Completed: 10:45         │  │ Email: john@example.com         │             │
│  │  Duration: 15m            │  │ Address: 123 Main St            │             │
│  │  [Completed]              │  └─────────────────────────────────┘             │
│  │                            │                                                   │
│  ├─ ● Filter Oil              │  ┌─────────────────────────────────┐             │
│  │  Assigned to You          │  │ Vehicle Information     [GREEN]  │             │
│  │  [START] [END]            │  ├─────────────────────────────────┤             │
│  │                            │  │ Plate: MH-01-AB-1234            │             │
│  └─ ● Top-up Oil              │  │ Make: Toyota                    │             │
│     Not Assigned to You      │  │ Model: Camry                    │             │
│     [Not Started]            │  │ Year: 2022                      │             │
│                              │  │ Color: Blue                     │             │
│  Wheel Alignment             │  └─────────────────────────────────┘             │
│  [2 steps]                   │                                                   │
│  ├─ ● Rotation Check          │  ┌─────────────────────────────────┐             │
│  │  Not Assigned to You      │  │ Job Summary            [ORANGE]  │             │
│  │  [Not Started]            │  ├─────────────────────────────────┤             │
│  │                            │  │ Total Steps: 10                 │             │
│  └─ ○ Alignment Adjustment    │  │ Completed: 3 ✓                 │             │
│     Not Assigned to You      │  │ Pending: 7 ⏳                   │             │
│     [Not Started]            │  ├─────────────────────────────────┤             │
│                              │  │ Total Time Spent: 2h 15m ⏱️     │             │
│                              │  └─────────────────────────────────┘             │
│                              │                                                   │
└─────────────────────────────────────────────────────────────────────────────────┘
```

## Color Coding

### Status Colors
- **Green (#10b981)**: Completed, assigned to current staff
- **Orange (#f59e0b)**: In Progress, Waiting, Pending
- **Blue (#3b82f6)**: Default, buttons, borders
- **Gray (#6b7280)**: Waiting status, unassigned steps
- **Light backgrounds**: #f8fafc, #f0fdf4, #eff6ff

### Cards
- **Customer Card**: Blue top border
- **Vehicle Card**: Green top border
- **Summary Card**: Orange top border

## Timeline Visual Indicators

```
Unassigned Step         Assigned to You         Completed Step
─────────────           ───────────────         ──────────────
    ○                       ◉                       ✓
  (Gray)               (Green circle)         (Green checkmark)
   
Step inactive         Step in progress        Step finished
```

## Responsive Breakpoints

### Desktop (1024px+)
```
┌────────────────────────┬──────────────┐
│                        │   INFO       │
│   TIMELINE (60%)       │   CARDS      │
│                        │   (40%)      │
└────────────────────────┴──────────────┘
```

### Tablet (768px - 1023px)
```
┌────────────────────────┐
│   INFO CARDS (100%)    │
├────────────────────────┤
│   TIMELINE (100%)      │
└────────────────────────┘
```

### Mobile (< 768px)
```
┌──────────────┐
│  JOB SLIDER  │
├──────────────┤
│  INFO CARDS  │
├──────────────┤
│  TIMELINE    │
└──────────────┘
```

## Interactive Elements

### Job Slider Card
```
Inactive State:
┌──────────────────┐
│ JOB-001          │
│ Waiting          │
│ John Smith       │
│ MH-01-AB-123     │
└──────────────────┘

Active State (Selected):
┌══════════════════┐
│ JOB-002          │
│ In Progress      │
│ Jane Doe         │
│ GJ-02-CD-456     │
└══════════════════┘  ← Blue border, light blue background
```

### Step Timeline Item
```
Not Assigned:
├─ ○ Step Name
│  [Gray indicator]
│  Not your responsibility

Assigned (Idle):
├─ ◉ Step Name
│  Assigned to You
│  [START] ← Blue button

Assigned (Running):
├─ ◉ Step Name
│  Assigned to You
│  [END] ← Green button

Completed:
├─ ✓ Step Name
│  Assigned to You
│  Started: 10:30
│  Completed: 10:45
│  Duration: 15m
```

## Typography Hierarchy

```
MY ASSIGNED JOBS                        2.5rem, Bold (H1)
Track and manage...                     1rem, Regular (Subtitle)

Select a Job                            1.3rem, Semi-bold (Section title)

Service Steps Timeline                  1.3rem, Semi-bold (Section title)
Oil Change                              1.1rem, Bold (Service name)
[3 steps]                               0.875rem, Medium (Step count)
Drain Oil                               1rem, Semi-bold (Step name)
Assigned to You                         0.75rem, Bold (Badge)
Started: 10:30                          0.875rem, Regular (Label)

Customer Information                    1.1rem, Bold (Card title)
Name:                                   0.95rem, Semi-bold (Label)
John Smith                              0.95rem, Regular (Value)
```

## Spacing & Layout

- Page padding: 2rem
- Section gap: 2rem
- Card padding: 1.5rem
- Step padding: 1rem
- Info row gap: 0.75rem
- Button padding: 0.5rem - 1rem
- Border radius: 8px - 16px

## Button States

### Refresh Button
```
Normal:     White bg, blue border, blue text
Hover:      Blue bg, blue border, white text + shadow + lift
```

### Start Step Button (Blue)
```
Normal:     Blue bg, white text
Hover:      Darker blue bg, white text + shadow + lift
```

### End Step Button (Green)
```
Normal:     Green bg, white text
Hover:      Darker green bg, white text + shadow + lift
```

## Loading States

```
When fetching job details:
┌──────────────────────────────────────┐
│         ⟳ LOADING...                  │
│  Loading your assigned jobs...       │
└──────────────────────────────────────┘

When no jobs assigned:
┌──────────────────────────────────────┐
│              ⚠️                        │
│          No Assigned Jobs             │
│  You don't have any jobs assigned    │
│        at the moment                  │
└──────────────────────────────────────┘
```

## Animation & Transitions

- Smooth scroll: 300ms, ease
- Color transitions: 300ms, ease
- Button hover: 200ms, ease
- Card hover: 300ms, ease (slight lift)
- Slider scroll: smooth, auto

---

**Design System**: Tailwind CSS  
**Color Palette**: Slate, Blue, Green, Orange, Gray  
**Max Width**: 1600px  
**Base Font Size**: 16px
