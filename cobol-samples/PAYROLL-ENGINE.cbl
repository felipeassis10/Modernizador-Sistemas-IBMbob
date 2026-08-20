      *================================================================*
      * PROGRAM:     PAYROLL-ENGINE                                    *
      * DESCRIPTION: ENTERPRISE PAYROLL CALCULATION ENGINE            *
      *              HANDLES GROSS-TO-NET SALARY COMPUTATION,          *
      *              PROGRESSIVE TAX BRACKETS, SOCIAL SECURITY,        *
      *              OVERTIME, BENEFITS DEDUCTIONS AND NET PAY.        *
      * AUTHOR:      LEGACY SYSTEMS CORP                               *
      * DATE:        1987-03-15                                        *
      * VERSION:     3.2.1                                             *
      *================================================================*
       IDENTIFICATION DIVISION.
       PROGRAM-ID. PAYROLL-ENGINE.
       AUTHOR. LEGACY-SYSTEMS-CORP.
       DATE-WRITTEN. 1987-03-15.
       DATE-COMPILED. 1987-03-15.

       ENVIRONMENT DIVISION.
       CONFIGURATION SECTION.
       SOURCE-COMPUTER. IBM-MAINFRAME.
       OBJECT-COMPUTER. IBM-MAINFRAME.

       INPUT-OUTPUT SECTION.
       FILE-CONTROL.
           SELECT EMPLOYEE-FILE  ASSIGN TO 'EMPFILE'
               ORGANIZATION IS INDEXED
               ACCESS MODE IS DYNAMIC
               RECORD KEY IS EMP-ID
               ALTERNATE RECORD KEY IS EMP-SSN WITH DUPLICATES
               FILE STATUS IS WS-EMP-FILE-STATUS.

           SELECT PAYROLL-OUTPUT ASSIGN TO 'PAYFILE'
               ORGANIZATION IS SEQUENTIAL
               ACCESS MODE IS SEQUENTIAL
               FILE STATUS IS WS-PAY-FILE-STATUS.

           SELECT TAX-TABLE-FILE ASSIGN TO 'TAXTABLE'
               ORGANIZATION IS INDEXED
               ACCESS MODE IS RANDOM
               RECORD KEY IS TAX-BRACKET-KEY
               FILE STATUS IS WS-TAX-FILE-STATUS.

       DATA DIVISION.
       FILE SECTION.

       FD  EMPLOYEE-FILE
           LABEL RECORDS ARE STANDARD
           RECORD CONTAINS 256 CHARACTERS.
       01  EMPLOYEE-RECORD.
           05  EMP-ID              PIC 9(8).
           05  EMP-SSN             PIC X(11).
           05  EMP-NAME.
               10  EMP-LAST-NAME   PIC X(30).
               10  EMP-FIRST-NAME  PIC X(20).
               10  EMP-MIDDLE-INIT PIC X(1).
           05  EMP-DEPARTMENT      PIC X(6).
           05  EMP-JOB-CODE        PIC X(4).
           05  EMP-STATUS          PIC X(1).
               88  EMP-ACTIVE      VALUE 'A'.
               88  EMP-INACTIVE    VALUE 'I'.
               88  EMP-TERMINATED  VALUE 'T'.
           05  EMP-PAY-TYPE        PIC X(1).
               88  EMP-SALARIED    VALUE 'S'.
               88  EMP-HOURLY      VALUE 'H'.
               88  EMP-CONTRACT    VALUE 'C'.
           05  EMP-BASE-SALARY     PIC 9(7)V99.
           05  EMP-HOURLY-RATE     PIC 9(5)V99.
           05  EMP-OVERTIME-RATE   PIC 9(5)V99.
           05  EMP-HIRE-DATE       PIC 9(8).
           05  EMP-TAX-STATE       PIC X(2).
           05  EMP-FEDERAL-EXEMPT  PIC 9(2).
           05  EMP-STATE-EXEMPT    PIC 9(2).
           05  EMP-MARITAL-STATUS  PIC X(1).
               88  EMP-SINGLE      VALUE 'S'.
               88  EMP-MARRIED     VALUE 'M'.
               88  EMP-HEAD-HOUSE  VALUE 'H'.
           05  EMP-HEALTH-PLAN     PIC X(2).
           05  EMP-DENTAL-PLAN     PIC X(1).
           05  EMP-VISION-PLAN     PIC X(1).
           05  EMP-401K-PERCENT    PIC 9(2)V99.
           05  EMP-UNION-CODE      PIC X(3).
           05  FILLER              PIC X(33).

       FD  PAYROLL-OUTPUT
           LABEL RECORDS ARE STANDARD
           RECORD CONTAINS 512 CHARACTERS.
       01  PAYROLL-RECORD.
           05  PAY-EMP-ID          PIC 9(8).
           05  PAY-PERIOD-START    PIC 9(8).
           05  PAY-PERIOD-END      PIC 9(8).
           05  PAY-GROSS           PIC 9(9)V99.
           05  PAY-REGULAR-HOURS   PIC 9(4)V99.
           05  PAY-OVERTIME-HOURS  PIC 9(4)V99.
           05  PAY-FEDERAL-TAX     PIC 9(7)V99.
           05  PAY-STATE-TAX       PIC 9(7)V99.
           05  PAY-SOCIAL-SEC      PIC 9(7)V99.
           05  PAY-MEDICARE        PIC 9(7)V99.
           05  PAY-HEALTH-DED      PIC 9(6)V99.
           05  PAY-DENTAL-DED      PIC 9(6)V99.
           05  PAY-VISION-DED      PIC 9(6)V99.
           05  PAY-401K-DED        PIC 9(7)V99.
           05  PAY-UNION-DUES      PIC 9(5)V99.
           05  PAY-NET             PIC 9(9)V99.
           05  PAY-CHECK-NUM       PIC 9(10).
           05  FILLER              PIC X(342).

       FD  TAX-TABLE-FILE
           LABEL RECORDS ARE STANDARD
           RECORD CONTAINS 64 CHARACTERS.
       01  TAX-TABLE-RECORD.
           05  TAX-BRACKET-KEY.
               10  TAX-YEAR        PIC 9(4).
               10  TAX-FILING-STATUS PIC X(1).
               10  TAX-BRACKET-NUM PIC 9(2).
           05  TAX-INCOME-FROM     PIC 9(9)V99.
           05  TAX-INCOME-TO       PIC 9(9)V99.
           05  TAX-RATE            PIC 9(2)V9(4).
           05  TAX-BASE-AMOUNT     PIC 9(9)V99.
           05  FILLER              PIC X(15).

       WORKING-STORAGE SECTION.

       01  WS-FILE-STATUSES.
           05  WS-EMP-FILE-STATUS  PIC XX VALUE SPACES.
           05  WS-PAY-FILE-STATUS  PIC XX VALUE SPACES.
           05  WS-TAX-FILE-STATUS  PIC XX VALUE SPACES.

       01  WS-PROGRAM-CONTROL.
           05  WS-RETURN-CODE      PIC 9(4) VALUE ZERO.
           05  WS-ERROR-FLAG       PIC X(1) VALUE 'N'.
               88  WS-NO-ERROR     VALUE 'N'.
               88  WS-HAS-ERROR    VALUE 'Y'.
           05  WS-EOF-FLAG         PIC X(1) VALUE 'N'.
               88  WS-EOF          VALUE 'Y'.
           05  WS-RECORDS-PROC     PIC 9(6) VALUE ZERO.
           05  WS-RECORDS-ERR      PIC 9(6) VALUE ZERO.
           05  WS-CURRENT-DATE.
               10  WS-CURR-YEAR    PIC 9(4).
               10  WS-CURR-MONTH   PIC 9(2).
               10  WS-CURR-DAY     PIC 9(2).

       01  WS-CALCULATION-FIELDS.
           05  WS-ANNUAL-SALARY    PIC 9(9)V99 VALUE ZERO.
           05  WS-PERIOD-GROSS     PIC 9(9)V99 VALUE ZERO.
           05  WS-REGULAR-PAY      PIC 9(9)V99 VALUE ZERO.
           05  WS-OVERTIME-PAY     PIC 9(9)V99 VALUE ZERO.
           05  WS-REGULAR-HOURS    PIC 9(4)V99 VALUE ZERO.
           05  WS-OVERTIME-HOURS   PIC 9(4)V99 VALUE ZERO.
           05  WS-STANDARD-HOURS   PIC 9(4)V99 VALUE 80.00.
           05  WS-OT-THRESHOLD     PIC 9(4)V99 VALUE 80.00.
           05  WS-PERIODS-PER-YEAR PIC 9(2)    VALUE 26.
           05  WS-TOTAL-HOURS      PIC 9(4)V99 VALUE ZERO.

       01  WS-TAX-CALCULATION.
           05  WS-TAXABLE-INCOME   PIC 9(9)V99 VALUE ZERO.
           05  WS-FEDERAL-TAX-AMT  PIC 9(7)V99 VALUE ZERO.
           05  WS-STATE-TAX-AMT    PIC 9(7)V99 VALUE ZERO.
           05  WS-FICA-WAGES       PIC 9(9)V99 VALUE ZERO.
           05  WS-SOCIAL-SEC-AMT   PIC 9(7)V99 VALUE ZERO.
           05  WS-MEDICARE-AMT     PIC 9(7)V99 VALUE ZERO.
           05  WS-SS-WAGE-BASE     PIC 9(9)V99 VALUE 160200.00.
           05  WS-SS-RATE          PIC 9(2)V9(4) VALUE 6.2000.
           05  WS-MEDICARE-RATE    PIC 9(2)V9(4) VALUE 1.4500.
           05  WS-ADD-MEDICARE-RT  PIC 9(2)V9(4) VALUE 0.9000.
           05  WS-ADD-MEDICARE-THR PIC 9(9)V99 VALUE 200000.00.
           05  WS-ANNUAL-GROSS-YTD PIC 9(9)V99 VALUE ZERO.
           05  WS-FEDERAL-EXEMPT-AMT PIC 9(7)V99 VALUE ZERO.
           05  WS-EXEMPTION-VALUE  PIC 9(5)V99 VALUE 4850.00.

       01  WS-BENEFIT-DEDUCTIONS.
           05  WS-HEALTH-DED-AMT   PIC 9(6)V99 VALUE ZERO.
           05  WS-DENTAL-DED-AMT   PIC 9(6)V99 VALUE ZERO.
           05  WS-VISION-DED-AMT   PIC 9(6)V99 VALUE ZERO.
           05  WS-401K-DED-AMT     PIC 9(7)V99 VALUE ZERO.
           05  WS-UNION-DUES-AMT   PIC 9(5)V99 VALUE ZERO.
           05  WS-TOTAL-DED        PIC 9(9)V99 VALUE ZERO.

       01  WS-BENEFIT-RATES.
           05  WS-HEALTH-PPO-EE    PIC 9(5)V99 VALUE 185.50.
           05  WS-HEALTH-PPO-FAM   PIC 9(5)V99 VALUE 520.00.
           05  WS-HEALTH-HMO-EE    PIC 9(5)V99 VALUE 95.00.
           05  WS-HEALTH-HMO-FAM   PIC 9(5)V99 VALUE 280.00.
           05  WS-DENTAL-SINGLE    PIC 9(4)V99 VALUE 22.50.
           05  WS-DENTAL-FAMILY    PIC 9(4)V99 VALUE 67.50.
           05  WS-VISION-SINGLE    PIC 9(4)V99 VALUE 8.75.
           05  WS-VISION-FAMILY    PIC 9(4)V99 VALUE 18.00.

       01  WS-UNION-RATES.
           05  WS-UNION-UAW-RATE   PIC 9(4)V99 VALUE 35.00.
           05  WS-UNION-IBT-RATE   PIC 9(4)V99 VALUE 42.50.
           05  WS-UNION-SEIU-RATE  PIC 9(4)V99 VALUE 28.75.

       01  WS-STATE-TAX-RATES.
           05  WS-CA-STATE-RATE    PIC 9(2)V9(4) VALUE 9.3000.
           05  WS-NY-STATE-RATE    PIC 9(2)V9(4) VALUE 6.8500.
           05  WS-TX-STATE-RATE    PIC 9(2)V9(4) VALUE 0.0000.
           05  WS-FL-STATE-RATE    PIC 9(2)V9(4) VALUE 0.0000.
           05  WS-IL-STATE-RATE    PIC 9(2)V9(4) VALUE 4.9500.
           05  WS-OH-STATE-RATE    PIC 9(2)V9(4) VALUE 3.9900.

       01  WS-NET-PAY.
           05  WS-NET-PAY-AMT      PIC 9(9)V99 VALUE ZERO.
           05  WS-CHECK-NUMBER     PIC 9(10)   VALUE ZERO.

       01  WS-ERROR-MESSAGES.
           05  WS-ERR-MSG          PIC X(80) VALUE SPACES.
           05  WS-ERR-CODE         PIC X(4)  VALUE SPACES.

       01  WS-PERIOD-INFO.
           05  WS-PAY-PERIOD-START PIC 9(8) VALUE ZERO.
           05  WS-PAY-PERIOD-END   PIC 9(8) VALUE ZERO.
           05  WS-PAY-YEAR         PIC 9(4) VALUE ZERO.

       PROCEDURE DIVISION.

       0000-MAIN-CONTROL.
           PERFORM 1000-INITIALIZATION
           PERFORM 2000-PROCESS-EMPLOYEES
               UNTIL WS-EOF
           PERFORM 9000-TERMINATION
           STOP RUN.

       1000-INITIALIZATION.
           MOVE FUNCTION CURRENT-DATE(1:8) TO WS-CURRENT-DATE
           OPEN INPUT  EMPLOYEE-FILE
                INPUT  TAX-TABLE-FILE
                OUTPUT PAYROLL-OUTPUT
           IF WS-EMP-FILE-STATUS NOT EQUAL '00'
               MOVE 'EMP-OPEN-FAIL' TO WS-ERR-MSG
               MOVE 'E001' TO WS-ERR-CODE
               SET WS-HAS-ERROR TO TRUE
               PERFORM 9900-FATAL-ERROR
           END-IF
           MOVE ZERO TO WS-RECORDS-PROC WS-RECORDS-ERR
           PERFORM 1100-SET-PAY-PERIOD
           READ EMPLOYEE-FILE NEXT RECORD
               AT END SET WS-EOF TO TRUE
           END-READ.

       1100-SET-PAY-PERIOD.
           MOVE WS-CURR-YEAR TO WS-PAY-YEAR
           COMPUTE WS-PAY-PERIOD-START =
               (WS-CURR-YEAR * 10000) +
               (WS-CURR-MONTH * 100) +
               WS-CURR-DAY - 13
           COMPUTE WS-PAY-PERIOD-END =
               (WS-CURR-YEAR * 10000) +
               (WS-CURR-MONTH * 100) +
               WS-CURR-DAY.

       2000-PROCESS-EMPLOYEES.
           IF EMP-ACTIVE AND NOT EMP-TERMINATED
               PERFORM 2100-CALCULATE-GROSS-PAY
               PERFORM 2200-CALCULATE-TAXES
               PERFORM 2300-CALCULATE-BENEFITS
               PERFORM 2400-CALCULATE-NET-PAY
               PERFORM 2500-WRITE-PAYROLL-RECORD
               ADD 1 TO WS-RECORDS-PROC
           END-IF
           READ EMPLOYEE-FILE NEXT RECORD
               AT END SET WS-EOF TO TRUE
           END-READ.

       2100-CALCULATE-GROSS-PAY.
           MOVE ZERO TO WS-PERIOD-GROSS WS-REGULAR-PAY
                        WS-OVERTIME-PAY WS-REGULAR-HOURS
                        WS-OVERTIME-HOURS
           EVALUATE TRUE
               WHEN EMP-SALARIED
                   PERFORM 2110-CALC-SALARY-GROSS
               WHEN EMP-HOURLY
                   PERFORM 2120-CALC-HOURLY-GROSS
               WHEN EMP-CONTRACT
                   PERFORM 2130-CALC-CONTRACT-GROSS
           END-EVALUATE.

       2110-CALC-SALARY-GROSS.
           COMPUTE WS-PERIOD-GROSS ROUNDED =
               EMP-BASE-SALARY / WS-PERIODS-PER-YEAR
           MOVE WS-STANDARD-HOURS TO WS-REGULAR-HOURS
           MOVE WS-PERIOD-GROSS TO WS-REGULAR-PAY
           MOVE ZERO TO WS-OVERTIME-PAY.

       2120-CALC-HOURLY-GROSS.
           ACCEPT WS-TOTAL-HOURS FROM TIME-CARD-INPUT
           IF WS-TOTAL-HOURS > WS-OT-THRESHOLD
               SUBTRACT WS-OT-THRESHOLD FROM WS-TOTAL-HOURS
                   GIVING WS-OVERTIME-HOURS
               MOVE WS-OT-THRESHOLD TO WS-REGULAR-HOURS
           ELSE
               MOVE WS-TOTAL-HOURS TO WS-REGULAR-HOURS
               MOVE ZERO TO WS-OVERTIME-HOURS
           END-IF
           COMPUTE WS-REGULAR-PAY ROUNDED =
               WS-REGULAR-HOURS * EMP-HOURLY-RATE
           IF WS-OVERTIME-HOURS > ZERO
               COMPUTE WS-OVERTIME-PAY ROUNDED =
                   WS-OVERTIME-HOURS * EMP-OVERTIME-RATE * 1.5
           END-IF
           COMPUTE WS-PERIOD-GROSS =
               WS-REGULAR-PAY + WS-OVERTIME-PAY.

       2130-CALC-CONTRACT-GROSS.
           MOVE EMP-BASE-SALARY TO WS-PERIOD-GROSS
           MOVE WS-PERIOD-GROSS TO WS-REGULAR-PAY
           MOVE ZERO TO WS-OVERTIME-PAY.

       2200-CALCULATE-TAXES.
           PERFORM 2210-CALC-FEDERAL-TAX
           PERFORM 2220-CALC-STATE-TAX
           PERFORM 2230-CALC-FICA.

       2210-CALC-FEDERAL-TAX.
           COMPUTE WS-FEDERAL-EXEMPT-AMT =
               EMP-FEDERAL-EXEMPT * WS-EXEMPTION-VALUE /
               WS-PERIODS-PER-YEAR
           COMPUTE WS-TAXABLE-INCOME =
               WS-PERIOD-GROSS - WS-FEDERAL-EXEMPT-AMT
           IF WS-TAXABLE-INCOME < ZERO
               MOVE ZERO TO WS-TAXABLE-INCOME
           END-IF
           MOVE EMP-MARITAL-STATUS TO TAX-FILING-STATUS
           MOVE WS-PAY-YEAR TO TAX-YEAR
           MOVE 01 TO TAX-BRACKET-NUM
           PERFORM 2211-LOOKUP-TAX-BRACKET
               UNTIL TAX-BRACKET-NUM > 7 OR
                     WS-TAXABLE-INCOME <= TAX-INCOME-TO
           COMPUTE WS-FEDERAL-TAX-AMT ROUNDED =
               TAX-BASE-AMOUNT +
               (WS-TAXABLE-INCOME - TAX-INCOME-FROM) * TAX-RATE / 100.

       2211-LOOKUP-TAX-BRACKET.
           READ TAX-TABLE-FILE
               KEY IS TAX-BRACKET-KEY
               INVALID KEY
                   MOVE ZERO TO WS-FEDERAL-TAX-AMT
                   MOVE 8 TO TAX-BRACKET-NUM
               NOT INVALID KEY
                   IF WS-TAXABLE-INCOME > TAX-INCOME-TO
                       ADD 1 TO TAX-BRACKET-NUM
                   END-IF
           END-READ.

       2220-CALC-STATE-TAX.
           EVALUATE EMP-TAX-STATE
               WHEN 'CA'
                   COMPUTE WS-STATE-TAX-AMT ROUNDED =
                       WS-PERIOD-GROSS * WS-CA-STATE-RATE / 100
               WHEN 'NY'
                   COMPUTE WS-STATE-TAX-AMT ROUNDED =
                       WS-PERIOD-GROSS * WS-NY-STATE-RATE / 100
               WHEN 'TX'
                   MOVE ZERO TO WS-STATE-TAX-AMT
               WHEN 'FL'
                   MOVE ZERO TO WS-STATE-TAX-AMT
               WHEN 'IL'
                   COMPUTE WS-STATE-TAX-AMT ROUNDED =
                       WS-PERIOD-GROSS * WS-IL-STATE-RATE / 100
               WHEN 'OH'
                   COMPUTE WS-STATE-TAX-AMT ROUNDED =
                       WS-PERIOD-GROSS * WS-OH-STATE-RATE / 100
               WHEN OTHER
                   COMPUTE WS-STATE-TAX-AMT ROUNDED =
                       WS-PERIOD-GROSS * 5.0000 / 100
           END-EVALUATE.

       2230-CALC-FICA.
           ADD WS-ANNUAL-GROSS-YTD WS-PERIOD-GROSS
               GIVING WS-FICA-WAGES
           IF WS-FICA-WAGES > WS-SS-WAGE-BASE
               IF WS-ANNUAL-GROSS-YTD >= WS-SS-WAGE-BASE
                   MOVE ZERO TO WS-SOCIAL-SEC-AMT
               ELSE
                   COMPUTE WS-SOCIAL-SEC-AMT ROUNDED =
                       (WS-SS-WAGE-BASE - WS-ANNUAL-GROSS-YTD) *
                       WS-SS-RATE / 100
               END-IF
           ELSE
               COMPUTE WS-SOCIAL-SEC-AMT ROUNDED =
                   WS-PERIOD-GROSS * WS-SS-RATE / 100
           END-IF
           COMPUTE WS-MEDICARE-AMT ROUNDED =
               WS-PERIOD-GROSS * WS-MEDICARE-RATE / 100
           IF WS-FICA-WAGES > WS-ADD-MEDICARE-THR
               COMPUTE WS-MEDICARE-AMT = WS-MEDICARE-AMT +
                   (WS-PERIOD-GROSS * WS-ADD-MEDICARE-RT / 100)
           END-IF.

       2300-CALCULATE-BENEFITS.
           MOVE ZERO TO WS-HEALTH-DED-AMT WS-DENTAL-DED-AMT
                        WS-VISION-DED-AMT WS-401K-DED-AMT
                        WS-UNION-DUES-AMT
           PERFORM 2310-CALC-HEALTH-DED
           PERFORM 2320-CALC-DENTAL-DED
           PERFORM 2330-CALC-VISION-DED
           PERFORM 2340-CALC-401K-DED
           PERFORM 2350-CALC-UNION-DUES.

       2310-CALC-HEALTH-DED.
           EVALUATE EMP-HEALTH-PLAN
               WHEN 'PP'
                   IF EMP-MARRIED
                       COMPUTE WS-HEALTH-DED-AMT =
                           WS-HEALTH-PPO-FAM / WS-PERIODS-PER-YEAR
                   ELSE
                       COMPUTE WS-HEALTH-DED-AMT =
                           WS-HEALTH-PPO-EE / WS-PERIODS-PER-YEAR
                   END-IF
               WHEN 'HM'
                   IF EMP-MARRIED OR EMP-HEAD-HOUSE
                       COMPUTE WS-HEALTH-DED-AMT =
                           WS-HEALTH-HMO-FAM / WS-PERIODS-PER-YEAR
                   ELSE
                       COMPUTE WS-HEALTH-DED-AMT =
                           WS-HEALTH-HMO-EE / WS-PERIODS-PER-YEAR
                   END-IF
               WHEN 'WV'
                   MOVE ZERO TO WS-HEALTH-DED-AMT
           END-EVALUATE.

       2320-CALC-DENTAL-DED.
           EVALUATE EMP-DENTAL-PLAN
               WHEN 'Y'
                   IF EMP-MARRIED OR EMP-HEAD-HOUSE
                       COMPUTE WS-DENTAL-DED-AMT =
                           WS-DENTAL-FAMILY / WS-PERIODS-PER-YEAR
                   ELSE
                       COMPUTE WS-DENTAL-DED-AMT =
                           WS-DENTAL-SINGLE / WS-PERIODS-PER-YEAR
                   END-IF
               WHEN 'N'
                   MOVE ZERO TO WS-DENTAL-DED-AMT
           END-EVALUATE.

       2330-CALC-VISION-DED.
           EVALUATE EMP-VISION-PLAN
               WHEN 'Y'
                   IF EMP-MARRIED OR EMP-HEAD-HOUSE
                       COMPUTE WS-VISION-DED-AMT =
                           WS-VISION-FAMILY / WS-PERIODS-PER-YEAR
                   ELSE
                       COMPUTE WS-VISION-DED-AMT =
                           WS-VISION-SINGLE / WS-PERIODS-PER-YEAR
                   END-IF
               WHEN 'N'
                   MOVE ZERO TO WS-VISION-DED-AMT
           END-EVALUATE.

       2340-CALC-401K-DED.
           IF EMP-401K-PERCENT > ZERO
               COMPUTE WS-401K-DED-AMT ROUNDED =
                   WS-PERIOD-GROSS * EMP-401K-PERCENT / 100
           END-IF.

       2350-CALC-UNION-DUES.
           EVALUATE EMP-UNION-CODE
               WHEN 'UAW'
                   MOVE WS-UNION-UAW-RATE TO WS-UNION-DUES-AMT
               WHEN 'IBT'
                   MOVE WS-UNION-IBT-RATE TO WS-UNION-DUES-AMT
               WHEN 'SEI'
                   MOVE WS-UNION-SEIU-RATE TO WS-UNION-DUES-AMT
               WHEN OTHER
                   MOVE ZERO TO WS-UNION-DUES-AMT
           END-EVALUATE.

       2400-CALCULATE-NET-PAY.
           COMPUTE WS-TOTAL-DED =
               WS-FEDERAL-TAX-AMT + WS-STATE-TAX-AMT +
               WS-SOCIAL-SEC-AMT  + WS-MEDICARE-AMT  +
               WS-HEALTH-DED-AMT  + WS-DENTAL-DED-AMT +
               WS-VISION-DED-AMT  + WS-401K-DED-AMT   +
               WS-UNION-DUES-AMT
           COMPUTE WS-NET-PAY-AMT =
               WS-PERIOD-GROSS - WS-TOTAL-DED
           IF WS-NET-PAY-AMT < ZERO
               MOVE ZERO TO WS-NET-PAY-AMT
               ADD 1 TO WS-RECORDS-ERR
               MOVE 'NEGATIVE-NET' TO WS-ERR-MSG
           END-IF
           ADD 1 TO WS-CHECK-NUMBER.

       2500-WRITE-PAYROLL-RECORD.
           MOVE EMP-ID            TO PAY-EMP-ID
           MOVE WS-PAY-PERIOD-START TO PAY-PERIOD-START
           MOVE WS-PAY-PERIOD-END   TO PAY-PERIOD-END
           MOVE WS-PERIOD-GROSS   TO PAY-GROSS
           MOVE WS-REGULAR-HOURS  TO PAY-REGULAR-HOURS
           MOVE WS-OVERTIME-HOURS TO PAY-OVERTIME-HOURS
           MOVE WS-FEDERAL-TAX-AMT TO PAY-FEDERAL-TAX
           MOVE WS-STATE-TAX-AMT  TO PAY-STATE-TAX
           MOVE WS-SOCIAL-SEC-AMT TO PAY-SOCIAL-SEC
           MOVE WS-MEDICARE-AMT   TO PAY-MEDICARE
           MOVE WS-HEALTH-DED-AMT TO PAY-HEALTH-DED
           MOVE WS-DENTAL-DED-AMT TO PAY-DENTAL-DED
           MOVE WS-VISION-DED-AMT TO PAY-VISION-DED
           MOVE WS-401K-DED-AMT   TO PAY-401K-DED
           MOVE WS-UNION-DUES-AMT TO PAY-UNION-DUES
           MOVE WS-NET-PAY-AMT    TO PAY-NET
           MOVE WS-CHECK-NUMBER   TO PAY-CHECK-NUM
           WRITE PAYROLL-RECORD
           IF WS-PAY-FILE-STATUS NOT EQUAL '00'
               MOVE 'WRITE-FAIL' TO WS-ERR-MSG
               SET WS-HAS-ERROR TO TRUE
           END-IF.

       9000-TERMINATION.
           CLOSE EMPLOYEE-FILE TAX-TABLE-FILE PAYROLL-OUTPUT
           DISPLAY 'PAYROLL-ENGINE COMPLETE'
           DISPLAY 'RECORDS PROCESSED: ' WS-RECORDS-PROC
           DISPLAY 'RECORDS WITH ERRORS: ' WS-RECORDS-ERR
           MOVE WS-RETURN-CODE TO RETURN-CODE.

       9900-FATAL-ERROR.
           DISPLAY 'FATAL ERROR: ' WS-ERR-MSG
           DISPLAY 'ERROR CODE: ' WS-ERR-CODE
           CLOSE EMPLOYEE-FILE TAX-TABLE-FILE PAYROLL-OUTPUT
           MOVE 16 TO RETURN-CODE
           STOP RUN.
