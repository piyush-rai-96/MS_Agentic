import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Button } from 'impact-ui/Button';
import { Card } from 'impact-ui/Card';
import { Input } from 'impact-ui/Input';
import { isAuthenticated, login } from '../auth';
import { EyeIcon, EyeOffIcon } from '../icons';
import NetworkBackground from '../components/NetworkBackground';
import ProductCarousel from '../components/ProductCarousel';
import impactLogo from '../assets/impact-logo.jpg';
import googleLogo from '../assets/google.svg';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(email, password) {
  const errors = {};
  if (!email.trim()) errors.email = 'Email is required';
  else if (!EMAIL_PATTERN.test(email.trim())) errors.email = 'Enter a valid email address';
  if (!password) errors.password = 'Password is required';
  return errors;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  if (isAuthenticated()) return <Navigate to="/home" replace />;

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = validate(email, password);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await login(email.trim(), password);
      navigate('/home', { replace: true });
    } catch (err) {
      setErrors({ form: err.message });
      setSubmitting(false);
    }
  };

  return (
    <div className="login-page">
      <header className="login-header">
        <div className="brand">
          <img className="brand-mark" src={impactLogo} alt="" />
          <span className="brand-text">
            IMPACT
            <small>ANALYTICS</small>
          </span>
        </div>
        <span className="platform-name">Smart Platform</span>
      </header>

      <main className="login-body">
        <section className="login-form-pane">
          <Card className="login-card" size="small" padding="60px 84px 44px" maxWidth={520} minHeight="auto">
            <form className="login-form" onSubmit={handleSubmit} noValidate>
              <h1 className="login-title">Sign in to your accounts</h1>

              <div className={errors.email ? 'field field--error' : 'field'}>
                <Input
                  id="login-email"
                  htmlFor="login-email"
                  name="email"
                  type="email"
                  label="Email"
                  placeholder="Enter your email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  isError={Boolean(errors.email)}
                  helperText={errors.email}
                  isHelperText={Boolean(errors.email)}
                />
              </div>

              <div className={errors.password ? 'field field--error' : 'field'}>
                <Input
                  id="login-password"
                  htmlFor="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  label="Password"
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  rightIcon={showPassword ? <EyeIcon /> : <EyeOffIcon />}
                  rightIconClick={() => setShowPassword((v) => !v)}
                  isError={Boolean(errors.password)}
                  helperText={errors.password}
                  isHelperText={Boolean(errors.password)}
                />
              </div>

              <div className="forgot-password">
                <Button className="forgot-btn" variant="url" size="small" htmlType="button">
                  Forgot Password?
                </Button>
              </div>

              {errors.form && (
                <p className="form-error" role="alert">
                  {errors.form}
                </p>
              )}

              <Button
                className="signin-btn"
                variant="primary"
                size="large"
                htmlType="submit"
                loading={submitting}
                fullWidth
              >
                Sign in
              </Button>

              <div className="divider">– or continue with –</div>

              <div className="sso">
                <Button
                  className="google-btn"
                  variant="secondary"
                  size="large"
                  htmlType="button"
                  icon={<img src={googleLogo} alt="" width="18" height="18" />}
                >
                  Google
                </Button>
              </div>

              <p className="help-text">
                Need any help?{' '}
                <a href="mailto:support@impactanalytics.co">Contact now</a>
              </p>
            </form>
          </Card>
        </section>

        <section className="login-hero">
          <NetworkBackground />
          <h2>Powering the AI in Retail</h2>
          <ProductCarousel />
        </section>
      </main>
    </div>
  );
}
