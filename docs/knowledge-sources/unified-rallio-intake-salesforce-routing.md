# Unified Rallio Intake & Salesforce Routing

## Goal
Create **one Rallio request portal and intake form** for clients/franchisees. All requests create a Salesforce Case and are automatically routed to the appropriate team based on the information submitted.

**Rallio = Client Portal & Intake**  
**Salesforce = Case Management, Routing & System of Record**  
**Internal Teams = Execution**

**Rallio → Salesforce → Appropriate Team/Queue**

## 1. Client Dashboard
Clients can view **open and historical requests** associated with their account/location.

**Display from Salesforce:**
- Case Name
- Status
- Creation Date
- Due Date
- Priority
- Location

**Portal Features:**
- View open and closed requests
- Open a request to view details
- Search and filter requests
- View status and updates
- Respond to an existing request
- Upload additional files
- Submit a new request

## 2. One Rallio Intake Form
### Client Information
Where possible, information should pre-populate based on the logged-in user.
- Email
- First Name
- Last Name
- Franchise Brand / Account Name
- Location Name
- Additional User Email(s) to be notified

### Request Information
- Subject / Request Name
- **Area of Support**
- **Type of Request**
- Is this an Urgent Request?
- Reasoning / Primary Request Reason
- Website URL, if applicable
- Full Description
- File Upload / Drag & Drop Files

### Area of Support
Instead of asking clients to select an internal Ignite department, they select the area where they need assistance.

Initial options could include:
- Website Support
- Billing
- Strategy / Marketing
- Performance / Reporting
- Account Support
- Cancellation
- Other

Salesforce then maps the selection to the appropriate internal department and queue.

### Dynamic Request Types
After selecting an **Area of Support**, the **Type of Request** options should update to show only relevant choices.

For example:

**Website Support**
- Website Edits
- Content Updates
- New Page
- Website Issue / Bug
- Forms
- Tracking / Technical Issue
- Other Website Request

**Billing**
- Invoice Question
- Payment Question
- Billing Change
- Other Billing Inquiry

**Strategy / Marketing**
- Strategy Question
- Campaign Request
- Marketing Recommendation
- Other Strategy Request

**Performance / Reporting**
- Reporting Question
- Dashboard Issue
- Performance Question
- Data Discrepancy

**Account Support**
- General Question
- Account Update
- User / Access Request
- Other Account Request

**Cancellation**
- Cancellation Request

**Other**
- General Request

Additional questions can appear dynamically when needed based on the selected request type.

## 3. Salesforce Case Creation & Routing
Every Rallio submission creates a **Salesforce Case**.

Salesforce uses the submission to determine:

**Brand / Account → Area of Support → Request Type → Salesforce Queue**

Example:

**Website Support → Website Edits → Help Desk Queue**

**Billing → Billing Inquiry → Billing / CS Queue**

**Strategy / Marketing → Strategy Question → Customer Success / Account Team**

**Performance / Reporting → Dashboard Issue → Appropriate Reporting/Analytics Team**

**Cancellation → Cancellation Request → Customer Success Queue**

The client does not need to know which internal team handles the request. Routing happens automatically after the Case is created.

## 4. Salesforce Connection
Rallio should sync with Salesforce to:
- Create a Salesforce Case
- Link the Case to the correct Account/Location
- Link the submitting Contact
- Populate the appropriate Case fields
- Route the Case to the correct Salesforce queue
- Sync Case Name, Status, Due Date and Priority back to Rallio
- Transfer attachments to the Salesforce Case
- Sync client-facing updates between Salesforce and Rallio

## 5. User Access & Permissions
Portal visibility should be based on Salesforce Account/Contact relationships.
- Confirm user exists as a Salesforce Contact
- Confirm Contact is associated with the correct Account/Location
- Support Parent/Child Account relationships
- Location users only see authorized location requests
- Corporate/Parent users can see authorized child-location requests
- Users associated with multiple locations can access the appropriate locations

## 6. Client Communication
Clients should be able to:
- Receive immediate submission confirmation
- View current Case status
- Receive and respond to updates
- Upload additional files
- Receive notifications when information or approval is required
- Receive notification when a request is completed

Client responses and attachments submitted through Rallio should sync to the corresponding Salesforce Case.

Client-facing updates made within Salesforce should sync back to Rallio.

## 7. Overall Workflow
**Client Logs Into Rallio**  
↓  
**Selects Area of Support**  
↓  
**Selects Request Type**  
↓  
**Completes Dynamic Intake Form**  
↓  
**Salesforce Case Created**  
↓  
**Account + Area of Support + Request Type Determine Routing**  
↓  
**Case Automatically Routed to Appropriate Queue**  
↓  
**Internal Team Manages Request**  
↓  
**Client Tracks Status & Communication in Rallio**  
↓  
**Case Completed / Client Notified**

## Key Setup Decisions
- Finalize Areas of Support
- Finalize Request Types under each Area of Support
- Map each combination to the appropriate Salesforce queue
- Determine which intake fields are required for each request type
- Determine which Salesforce statuses are client-facing
- Determine which Salesforce comments/updates sync to Rallio
- Determine whether Email-to-Case remains available
- Define routing/reassignment rules for requests involving multiple teams
